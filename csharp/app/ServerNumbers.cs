using Shop;

namespace Garage.Csharp;

/// <summary>
/// Bellek deneyinin aynı ölçümleri, bu proje derlenirken GitHub'ın makinesinde alınmış hâliyle.
/// Değerleri scripts/csharp.mjs yazar (ServerNumbers.g.cs, depoda durmaz); o dosya yoksa karşılaştırma sütunu görünmez.
/// </summary>
public static partial class ServerNumbers
{
    static readonly Dictionary<string, (long Bytes, double Milliseconds)> values = [];

    static ServerNumbers() => Fill();

    public static bool Known => values.Count > 0;

    public static (long Bytes, double Milliseconds)? Find(AllocationTopic topic, int n, string key) =>
        values.TryGetValue($"{topic}/{n}/{key}", out var found) ? found : null;

    static partial void Fill();
}
