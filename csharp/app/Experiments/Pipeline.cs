namespace Shop;

/// <summary>Bir isteğin yolda taşıdıkları: ASP.NET Core'daki HttpContext'in çok küçüğü.</summary>
public sealed class Ctx(string user, string path)
{
    public string User => user;
    public string Path => path;
    public int Status { get; set; } = 200;
    public string Body { get; set; } = "";
}

#region mw-kur
public delegate Task Handler(Ctx ctx);

// ASP.NET Core'daki app.Use(…) zincirinin özü | the essence of app.Use(…) in ASP.NET Core
public sealed class Pipeline
{
    readonly List<Func<Handler, Handler>> layers = [];

    public Pipeline Use(Func<Ctx, Handler, Task> middleware)
    {
        layers.Add(next => ctx => middleware(ctx, next));
        return this;
    }

    public Handler Build(Handler endpoint)
    {
        var app = endpoint;
        // sondan başa sarar: ilk eklenen en dışta kalır | wraps from last to first: the first one added ends up outermost
        for (var i = layers.Count - 1; i >= 0; i--) app = layers[i](app);
        return app;
    }
}
#endregion

/// <summary>Önbellek sunucusu; Down iken her çağrı zaman aşımına uğrar.</summary>
public sealed class CacheServer
{
    readonly Dictionary<string, string> values = [];

    public bool Down { get; set; }

    public Task<string?> GetAsync(string key) =>
        Down ? Task.FromException<string?>(new TimeoutException("cache")) : Task.FromResult(values.GetValueOrDefault(key));

    public Task SetAsync(string key, string value)
    {
        values[key] = value;
        return Task.CompletedTask;
    }
}

public enum Layer { Log, Errors, Auth, Cache }

/// <summary>Bir isteğin bir katmanda başına gelen. Katmanların koduna dokunmadan, dışarıdan izlenir.</summary>
public sealed class Step
{
    public bool Entered { get; internal set; }
    public bool CalledNext { get; internal set; }
    public bool InnerThrew { get; internal set; }
    public bool Threw { get; internal set; }
    public int Status { get; internal set; }

    /// <summary>İçeriden gelen istisnayı yakaladı, dışarı bırakmadı.</summary>
    public bool Caught => InnerThrew && !Threw;

    /// <summary>next'i çağırmadan cevap verdi.</summary>
    public bool ShortCircuited => Entered && !CalledNext && !Threw;
}

public sealed record Visit(Ctx Ctx, bool Unhandled, string? LogLine, IReadOnlyDictionary<Layer, Step> Steps, Step Endpoint);

/// <summary>Dört middleware, bir uç ve üç istek. Sıra dışarıdan verilir.</summary>
public sealed class Shopfront
{
    public const string Path = "/orders/42";
    public const string Owner = "Ayşe", Stranger = "Burak";

    readonly CacheServer cache = new();
    readonly List<string> log = [];
    readonly Handler app;
    Dictionary<Layer, Step> steps = [];
    Step endpoint = new();

    Shopfront(IReadOnlyList<Layer> order)
    {
        var pipeline = new Pipeline();
        foreach (var layer in order) pipeline.Use(Watched(layer));
        app = pipeline.Build(async ctx =>
        {
            endpoint.Entered = true;
            await EndpointAsync(ctx);
            endpoint.Status = ctx.Status;
        });
    }

    /// <summary>Sırayla: siparişin sahibi, başka biri, sonra önbellek sunucusu düşükken yine sahibi.</summary>
    public static async Task<IReadOnlyList<Visit>> RunAsync(IReadOnlyList<Layer> order)
    {
        var shop = new Shopfront(order);
        var first = await shop.SendAsync(Owner);
        var second = await shop.SendAsync(Stranger);
        shop.cache.Down = true;
        return [first, second, await shop.SendAsync(Owner)];
    }

    async Task<Visit> SendAsync(string user)
    {
        var ctx = new Ctx(user, Path);
        steps = Enum.GetValues<Layer>().ToDictionary(layer => layer, _ => new Step());
        endpoint = new Step();
        log.Clear();
        var unhandled = false;
        try
        {
            await app(ctx);
        }
        catch (TimeoutException)        // hiçbir katman yakalamadı: sunucu boş bir 500 döner
        {
            unhandled = true;
            ctx.Status = 500;
            ctx.Body = "";
        }
        return new Visit(ctx, unhandled, log.LastOrDefault(), steps, endpoint);
    }

    #region mw-dort
    async Task LogAsync(Ctx ctx, Handler next)
    {
        try { await next(ctx); }
        finally { log.Add($"{ctx.User} GET {ctx.Path} → {ctx.Status}"); }
    }

    async Task ErrorsAsync(Ctx ctx, Handler next)
    {
        try { await next(ctx); }
        catch (Exception)
        {
            ctx.Status = 500;
            ctx.Body = """{ "title": "Something went wrong" }""";
        }
    }

    async Task AuthAsync(Ctx ctx, Handler next)
    {
        if (ctx.User != Owner) { ctx.Status = 403; return; }        // next çağrılmadı: kısa devre | next isn't called: a short circuit
        await next(ctx);
    }

    async Task CacheAsync(Ctx ctx, Handler next)
    {
        if (await cache.GetAsync(ctx.Path) is { } hit) { ctx.Body = hit; return; }
        await next(ctx);
        if (ctx.Status == 200) await cache.SetAsync(ctx.Path, ctx.Body);    // anahtar yalnız adres | the key is just the path
    }
    #endregion

    static Task EndpointAsync(Ctx ctx)
    {
        ctx.Body = """{ "id": 42, "owner": "Ayşe" }""";
        return Task.CompletedTask;
    }

    Func<Ctx, Handler, Task> Middleware(Layer layer) => layer switch
    {
        Layer.Log => LogAsync,
        Layer.Errors => ErrorsAsync,
        Layer.Auth => AuthAsync,
        _ => CacheAsync
    };

    Func<Ctx, Handler, Task> Watched(Layer layer)
    {
        var middleware = Middleware(layer);
        return async (ctx, next) =>
        {
            var step = steps[layer];
            step.Entered = true;
            try
            {
                await middleware(ctx, async inner =>
                {
                    step.CalledNext = true;
                    try { await next(inner); }
                    catch { step.InnerThrew = true; throw; }
                });
            }
            catch { step.Threw = true; throw; }
            finally { step.Status = ctx.Status; }
        };
    }
}
