using Microsoft.Extensions.DependencyInjection;

namespace Shop;

/// <summary>Kurulan ve kapanan nesneleri sayar; her nesne numarasını buradan alır.</summary>
public sealed class Ledger
{
    readonly Dictionary<Type, (int Made, int Closed)> counts = [];

    public int Made<T>() => counts.GetValueOrDefault(typeof(T)).Made;
    public int Closed<T>() => counts.GetValueOrDefault(typeof(T)).Closed;

    internal int Open(Type type)
    {
        var (made, closed) = counts.GetValueOrDefault(type);
        counts[type] = (made + 1, closed);
        return made + 1;
    }

    internal void Close(Type type)
    {
        var (made, closed) = counts.GetValueOrDefault(type);
        counts[type] = (made, closed + 1);
    }
}

/// <summary>Kurulurken numara alan, Dispose edilince haber veren nesne.</summary>
public abstract class Tracked : IDisposable
{
    readonly Ledger ledger;

    protected Tracked(Ledger ledger)
    {
        this.ledger = ledger;
        No = ledger.Open(GetType());
    }

    public int No { get; }
    public bool IsClosed { get; private set; }

    public void Dispose()
    {
        if (IsClosed) return;
        IsClosed = true;
        ledger.Close(GetType());
    }
}

public sealed class PriceCache(Ledger ledger) : Tracked(ledger);

public sealed class OrderValidator(Ledger ledger) : Tracked(ledger);

/// <summary>DbContext'e benzer: okuduğu satırları izler, kapanana kadar bellekte tutar.</summary>
public sealed class AppDb(Ledger ledger) : Tracked(ledger)
{
    readonly List<object> tracked = [];

    public int Load(int rows)
    {
        for (var i = 0; i < rows; i++) tracked.Add(new object());
        return tracked.Count;
    }
}

public sealed class OrderService(PriceCache prices, AppDb db, OrderValidator validator)
{
    public PriceCache Prices => prices;
    public AppDb Db => db;
    public OrderValidator Validator => validator;
}

public sealed class StockService(PriceCache prices, AppDb db, OrderValidator validator)
{
    public PriceCache Prices => prices;
    public AppDb Db => db;
    public OrderValidator Validator => validator;
}

/// <summary>Bir istekte iki servise verilen nesnelerin numaraları.</summary>
public readonly record struct Pair(int Orders, int Stock)
{
    public bool Same => Orders == Stock;
}

public sealed record Round(int No, Pair Prices, Pair Db, Pair Validator);

/// <summary>Gerçek DI kapsayıcısı: her Send bir istek, yani bir kapsam.</summary>
public sealed class LifetimeDemo : IDisposable
{
    readonly ServiceProvider provider;
    readonly List<Round> rounds = [];

    public LifetimeDemo()
    {
        var services = new ServiceCollection();
        services.AddSingleton(Ledger);
        services.AddScoped<OrderService>();
        services.AddScoped<StockService>();
        Register(services);
        provider = services.BuildServiceProvider(validateScopes: true);
    }

    public Ledger Ledger { get; } = new();
    public IReadOnlyList<Round> Rounds => rounds;

    #region di-kayit
    static void Register(IServiceCollection services)
    {
        services.AddSingleton<PriceCache>();        // uygulama boyunca tek nesne | one object for the whole app
        services.AddScoped<AppDb>();                // istek başına bir nesne | one object per request
        services.AddTransient<OrderValidator>();    // her isteyene yeni bir nesne | a new object every time
    }
    #endregion

    public void Send()
    {
        #region di-istek
        using var scope = provider.CreateScope();   // ASP.NET Core bunu her istekte kendisi yapar | ASP.NET Core does this for every request
        var orders = scope.ServiceProvider.GetRequiredService<OrderService>();
        var stock = scope.ServiceProvider.GetRequiredService<StockService>();
        #endregion

        rounds.Add(new Round(rounds.Count + 1,
            new Pair(orders.Prices.No, stock.Prices.No),
            new Pair(orders.Db.No, stock.Db.No),
            new Pair(orders.Validator.No, stock.Validator.No)));
    }

    public void Dispose() => provider.Dispose();
}

public readonly record struct Refreshed(AppDb Db, int Rows);

#region di-tuzak
// Singleton olarak kayıtlı ama Scoped bir nesneyi elinde tutuyor | registered as a singleton, yet it holds on to a scoped object
public sealed class ReportCache(AppDb db)
{
    public Refreshed Refresh() => new(db, db.Load(rows: 100));
}
#endregion

#region di-cozum
// Singleton kalabilir: AppDb'ye ihtiyacı olunca kendi kapsamını açar | it can stay a singleton: it opens its own scope when it needs AppDb
public sealed class ScopedReportCache(IServiceScopeFactory scopes)
{
    public Refreshed Refresh()
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDb>();
        return new(db, db.Load(rows: 100));
    }   // kapsamla birlikte AppDb de kapanır | AppDb closes together with the scope
}
#endregion

public sealed record TrapRound(int No, int ReportDb, bool ReportDbClosed, int Rows, int OwnDb);

/// <summary>Singleton'ın Scoped bir nesne istemesi: denetim açıkken ve kapalıyken.</summary>
public sealed class TrapDemo
{
    readonly List<TrapRound> rounds = [];

    public TrapDemo(bool useFactory, bool validate, int requests = 3)
    {
        var services = new ServiceCollection();
        services.AddSingleton(new Ledger());
        services.AddScoped<AppDb>();
        if (useFactory) services.AddSingleton<ScopedReportCache>();
        else services.AddSingleton<ReportCache>();

        try
        {
            #region di-denetim
            using var provider = services.BuildServiceProvider(new ServiceProviderOptions
            {
                ValidateScopes = validate,      // ASP.NET Core ikisini de Development ortamında kendisi açar
                ValidateOnBuild = validate      // | ASP.NET Core turns both on by itself in Development
            });
            #endregion

            for (var i = 1; i <= requests; i++)
            {
                using var scope = provider.CreateScope();
                var report = useFactory
                    ? scope.ServiceProvider.GetRequiredService<ScopedReportCache>().Refresh()
                    : scope.ServiceProvider.GetRequiredService<ReportCache>().Refresh();
                var own = scope.ServiceProvider.GetRequiredService<AppDb>();
                rounds.Add(new TrapRound(i, report.Db.No, report.Db.IsClosed, report.Rows, own.No));
            }
        }
        catch (AggregateException e)
        {
            var first = e.InnerExceptions[0];
            Error = (first.InnerException ?? first).Message;
        }
    }

    public IReadOnlyList<TrapRound> Rounds => rounds;

    /// <summary>Kapsayıcının verdiği hata, olduğu gibi.</summary>
    public string? Error { get; }
}
