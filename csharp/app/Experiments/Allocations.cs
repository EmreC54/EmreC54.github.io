using System.Diagnostics;
using System.Text;

namespace Shop;

public sealed record Measurement(string Key, long Bytes, double Milliseconds, int Collections);

public enum AllocationTopic { Text, List, Shape }

/// <summary>Aynı işi üç yolla yapar; ayrılan belleği ve süreyi .NET'in kendi sayaçlarından okur.</summary>
public static class Allocations
{
    public static readonly int[] TextSizes = [100, 1_000, 5_000];
    public static readonly int[] ItemSizes = [1_000, 10_000, 100_000];

    public static int[] Sizes(AllocationTopic topic) => topic == AllocationTopic.Text ? TextSizes : ItemSizes;

    /// <summary>Sonuç buraya yazılır ki derleyici işi boşa sayıp atmasın.</summary>
    public static object? Sink { get; private set; }

    public static IReadOnlyList<Measurement> Run(AllocationTopic topic, int n) => topic switch
    {
        AllocationTopic.Text => [Measure("plus", () => Plus(n)), Measure("builder", () => Builder(n)), Measure("concat", () => Concat(n))],
        AllocationTopic.List => [Measure("grow", () => Grow(n)), Measure("sized", () => Sized(n)), Measure("array", () => Filled(n))],
        _ => [Measure("class", () => Classes(n)), Measure("struct", () => Structs(n)), Measure("boxed", () => Boxed(n))]
    };

    #region bellek-olc
    static Measurement Measure(string key, Func<object> work)
    {
        Sink = work();                                      // ısınma turu, sayılmaz | a warm-up round, not counted
        var collections = Collections();
        var started = Stopwatch.GetTimestamp();
        var before = GC.GetAllocatedBytesForCurrentThread();
        Sink = work();
        var bytes = GC.GetAllocatedBytesForCurrentThread() - before;
        var time = Stopwatch.GetElapsedTime(started);
        return new(key, bytes, time.TotalMilliseconds, Collections() - collections);
    }

    // Tarayıcıdaki Mono küçük ve büyük toplamaları ayrı sayar | Mono, in the browser, counts minor and major collections separately
    static int Collections() => GC.CollectionCount(0) + GC.CollectionCount(GC.MaxGeneration);
    #endregion

    #region bellek-metin
    static string Plus(int n)
    {
        var text = "";
        for (var i = 0; i < n; i++) text += "satır;";       // her turda baştan yeni bir metin | a whole new string every round
        return text;
    }

    static string Builder(int n)
    {
        var text = new StringBuilder();
        for (var i = 0; i < n; i++) text.Append("satır;");  // aynı tampona ekler, dolunca büyütür | appends to a buffer, grows it when full
        return text.ToString();
    }

    static string Concat(int n) => string.Concat(Enumerable.Repeat("satır;", n));
    #endregion

    #region bellek-liste
    static List<int> Grow(int n)
    {
        var list = new List<int>();                         // 4, 8, 16… dolunca iki katını açıp kopyalar | when full: opens one twice the size, copies
        for (var i = 0; i < n; i++) list.Add(i);
        return list;
    }

    static List<int> Sized(int n)
    {
        var list = new List<int>(n);                        // kaç öğe geleceği belliyse söyle | say how many are coming if you know
        for (var i = 0; i < n; i++) list.Add(i);
        return list;
    }

    static int[] Filled(int n)
    {
        var array = new int[n];
        for (var i = 0; i < n; i++) array[i] = i;
        return array;
    }
    #endregion

    #region bellek-bicim
    sealed class PointClass(int x, int y) { public int X => x; public int Y => y; }
    readonly record struct PointStruct(int X, int Y);

    static PointClass[] Classes(int n)
    {
        var points = new PointClass[n];                     // dizide adresler var, nesneler ayrı yerde | the array holds addresses to objects elsewhere
        for (var i = 0; i < n; i++) points[i] = new PointClass(i, i);
        return points;
    }

    static PointStruct[] Structs(int n)
    {
        var points = new PointStruct[n];                    // değerler dizinin içinde, yan yana | the values sit inside the array, side by side
        for (var i = 0; i < n; i++) points[i] = new PointStruct(i, i);
        return points;
    }

    static object[] Boxed(int n)
    {
        var points = new object[n];
        for (var i = 0; i < n; i++) points[i] = new PointStruct(i, i);  // her biri kutulanır (boxing) | each one gets boxed
        return points;
    }
    #endregion
}
