using System.Diagnostics;

namespace Shop;

public enum CallState { NotStarted, Running, Done, Failed, Cancelled }

public enum AwaitMode { OneByOne, Together, AtMostTwo }

public enum Trouble { None, RateFails, CancelAt600 }

/// <summary>Ürün sayfasının çağırdığı bir servis: ne kadar beklettiği ve ölçülen başı, sonu (ms).</summary>
public sealed class Call(string key, int milliseconds)
{
    public string Key => key;
    public int Milliseconds => milliseconds;
    public CallState State { get; internal set; }
    public double Started { get; internal set; }
    public double Ended { get; internal set; }
}

/// <summary>Beş servise giden bir ürün sayfası. Beklemeler Task.Delay, süreler Stopwatch: hepsi gerçekten geçiyor.</summary>
public sealed class ProductPage(Action changed)
{
    readonly Stopwatch clock = new();
    readonly HashSet<int> threads = [];
    bool rateFails;

    public IReadOnlyList<Call> Calls { get; } =
        [new("product", 300), new("stock", 500), new("rate", 250), new("reviews", 400), new("related", 350)];

    public bool Finished { get; private set; }
    public double Total { get; private set; }
    public int Threads => threads.Count;

    /// <summary>await'in fırlattığı istisnanın adı.</summary>
    public string? Error { get; private set; }

    public async Task RunAsync(AwaitMode mode, Trouble trouble, CancellationToken abandon = default)
    {
        rateFails = trouble == Trouble.RateFails;
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(abandon);
        if (trouble == Trouble.CancelAt600) cancel.CancelAfter(TimeSpan.FromMilliseconds(600));

        clock.Restart();
        try
        {
            await (mode switch
            {
                AwaitMode.OneByOne => OneByOneAsync(cancel.Token),
                AwaitMode.Together => TogetherAsync(cancel.Token),
                _ => AtMostAsync(2, cancel.Token)
            });
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException)
        {
            Error = e.GetType().Name;
        }
        Total = clock.Elapsed.TotalMilliseconds;
        Finished = true;
        changed();
    }

    #region async-sirayla
    async Task OneByOneAsync(CancellationToken ct)
    {
        foreach (var call in Calls)
            await FetchAsync(call, ct);                         // bitmeden sıradaki başlamaz | the next one can't start until this is done
    }
    #endregion

    #region async-birlikte
    Task TogetherAsync(CancellationToken ct) =>
        Task.WhenAll(Calls.Select(call => FetchAsync(call, ct)));   // beşi de hemen başlar | all five start right away
    #endregion

    #region async-enfazla
    async Task AtMostAsync(int limit, CancellationToken ct)
    {
        using var gate = new SemaphoreSlim(limit);
        await Task.WhenAll(Calls.Select(async call =>
        {
            await gate.WaitAsync(ct);                           // boş yer yoksa bekle | wait for a free slot
            try { await FetchAsync(call, ct); }
            finally { gate.Release(); }
        }));
    }
    #endregion

    async Task FetchAsync(Call call, CancellationToken ct)
    {
        call.State = CallState.Running;
        call.Started = clock.Elapsed.TotalMilliseconds;
        threads.Add(Environment.CurrentManagedThreadId);
        changed();
        try
        {
            await Task.Delay(call.Milliseconds, ct);            // servisin cevabını beklemek
            if (rateFails && call.Key == "rate") throw new HttpRequestException("503 Service Unavailable");
            call.State = CallState.Done;
        }
        catch (OperationCanceledException)
        {
            call.State = CallState.Cancelled;
            throw;
        }
        catch (HttpRequestException)
        {
            call.State = CallState.Failed;
            throw;
        }
        finally
        {
            call.Ended = clock.Elapsed.TotalMilliseconds;
            threads.Add(Environment.CurrentManagedThreadId);
            changed();
        }
    }
}
