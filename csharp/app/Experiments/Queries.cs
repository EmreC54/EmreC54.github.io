namespace Shop;

public sealed record Order(int Id, int Total);

/// <summary>Sorgunun bir aşamasından geçen bir sipariş ve kaçıncı okumada geçtiği.</summary>
public readonly record struct Pull(string Stage, int OrderId, int Reading);

public enum QueryShape { All, FirstTwo, TopTwo }

public enum ReadPlan { Once, ThreeTimes, ListThenThreeTimes }

public static class Watching
{
    #region linq-gozle
    // Araya girer, geçen her öğeyi haber verir; sonucu değiştirmez | sits in between and reports every item; it doesn't change the result
    public static IEnumerable<T> Watch<T>(this IEnumerable<T> source, Action<T> saw)
    {
        foreach (var item in source)
        {
            saw(item);
            yield return item;
        }
    }
    #endregion
}

public sealed class QueryDemo
{
    readonly List<Order> orders =
        [new(1, 40), new(2, 180), new(3, 95), new(4, 320), new(5, 60), new(6, 150), new(7, 210), new(8, 75)];
    readonly List<Pull> pulls = [];
    readonly List<int> result = [];
    int reading;

    public QueryDemo(QueryShape shape, ReadPlan plan, bool lateOrder)
    {
        #region linq-sorgu
        IEnumerable<Order> query = orders.Watch(o => Note("source", o))
            .Where(o => o.Total >= 100).Watch(o => Note("where", o));

        if (shape == QueryShape.TopTwo)
            query = query.OrderByDescending(o => o.Total).Watch(o => Note("order", o));

        if (shape != QueryShape.All)
            query = query.Take(2).Watch(o => Note("take", o));
        // buraya kadar listeden tek satır okunmadı: sorgu daha yalnız bir tarif | not one row has been read so far: the query is only a recipe
        #endregion

        BeforeReading = pulls.Count;

        #region linq-oku
        if (plan == ReadPlan.ListThenThreeTimes)
            query = query.ToList();                         // burada bir kez çalışır, sonucu bellekte tutar | runs once here and keeps the result in memory

        if (lateOrder)
            orders.Add(new Order(9, 900));                  // sorgu yazıldıktan sonra gelen sipariş | an order that arrives after the query was written

        if (plan != ReadPlan.Once)
        {
            reading = 1; HasAny = query.Any();
            reading = 2; Count = query.Count();
            reading = 3;
        }
        foreach (var order in query)
            result.Add(order.Id);
        #endregion
    }

    public int BeforeReading { get; }
    public bool HasAny { get; }
    public int Count { get; }
    public IReadOnlyList<Pull> Pulls => pulls;
    public IReadOnlyList<int> Result => result;

    /// <summary>Listeden (ya da veritabanından) kaç satır okundu?</summary>
    public int SourceRows => pulls.Count(p => p.Stage == "source");

    void Note(string stage, Order order) => pulls.Add(new Pull(stage, order.Id, reading));
}
