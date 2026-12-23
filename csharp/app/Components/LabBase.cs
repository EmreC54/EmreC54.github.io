using System.Globalization;
using Microsoft.AspNetCore.Components;

namespace Garage.Csharp.Components;

/// <summary>Deneylerin ortak yanı: sayfanın dili, derin bağlantıyla gelen ayar ve sayı biçimleri.</summary>
public abstract class LabBase : ComponentBase
{
    string? applied;

    [Parameter] public string Lang { get; set; } = "tr";

    /// <summary>#lab-di:tuzak gibi bir bağlantının ayarı. '#' sonrası sayaçtır: aynı bağlantıya yeniden basmak da işlesin.</summary>
    [Parameter] public string? Preset { get; set; }

    protected bool En => Lang == "en";

    protected override void OnParametersSet()
    {
        if (Preset is null || Preset == applied) return;
        applied = Preset;
        Open(Preset.Split('#')[0]);
    }

    protected virtual void Open(string preset) { }

    protected string T(string tr, string en) => En ? en : tr;

    protected static MarkupString Html(string html) => new(html);

    // Kültür verisi indirilmiyor (InvariantGlobalization): Türkçede binlik ayırıcı nokta, ondalık virgül
    protected string N(double value, int digits = 0)
    {
        var text = value.ToString("N" + digits, CultureInfo.InvariantCulture);
        return En ? text : string.Create(text.Length, text, static (span, source) =>
        {
            for (var i = 0; i < span.Length; i++) span[i] = source[i] switch { ',' => '.', '.' => ',', var c => c };
        });
    }

    protected string Ms(double value) =>
        value < 0.1 ? T("0,1 ms’den az", "under 0.1 ms") : N(value, value < 10 ? 1 : 0) + " ms";

    protected string Bytes(double value) => value switch
    {
        < 1_000 => N(value) + " B",
        < 1_000_000 => N(value / 1_000, value < 100_000 ? 1 : 0) + " KB",
        _ => N(value / 1_000_000, value < 100_000_000 ? 1 : 0) + " MB"
    };
}
