// Deneylerin çekirdeği için testler:  dotnet run --project csharp/test
// Bellek deneyinin sunucudaki sayıları: dotnet run -c Release --project csharp/test -- --olc <dosya.cs>
using System.Globalization;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using Shop;

if (args is ["--olc", var target])
{
    WriteServerNumbers(target);
    return 0;
}

int passed = 0, failed = 0;

void Check(string what, bool ok, object? seen = null)
{
    if (ok) { passed++; return; }
    failed++;
    Console.WriteLine($"  ✗ {what}{(seen is null ? "" : $"  (görülen: {seen})")}");
}

// ------------------------------------------------------------------ DI yaşam süreleri
{
    var demo = new LifetimeDemo();
    for (var i = 0; i < 3; i++) demo.Send();
    var rounds = demo.Rounds;
    Check("Singleton: üç istekte de aynı nesne", rounds.All(r => r.Prices == new Pair(1, 1)));
    Check("Scoped: istek içinde aynı, istekler arasında ayrı", rounds.Select(r => r.Db).SequenceEqual([new Pair(1, 1), new Pair(2, 2), new Pair(3, 3)]));
    Check("Transient: her isteyene ayrı", rounds.All(r => !r.Validator.Same) && demo.Ledger.Made<OrderValidator>() == 6);
    Check("istek bitince Scoped ve Transient kapandı", demo.Ledger.Closed<AppDb>() == 3 && demo.Ledger.Closed<OrderValidator>() == 6);
    Check("Singleton hâlâ açık", demo.Ledger.Closed<PriceCache>() == 0);
    demo.Dispose();
    Check("uygulama kapanınca Singleton da kapandı", demo.Ledger.Closed<PriceCache>() == 1);

    var held = new TrapDemo(useFactory: false, validate: false);
    Check("tuzak: aynı AppDb, birikip duran satırlar", held.Rounds.Select(r => (r.ReportDb, r.ReportDbClosed, r.Rows)).SequenceEqual([(1, false, 100), (1, false, 200), (1, false, 300)]));
    Check("tuzak: isteklerin kendi AppDb'leri ayrı", held.Rounds.Select(r => r.OwnDb).SequenceEqual([2, 3, 4]));
    var caught = new TrapDemo(useFactory: false, validate: true);
    Check("denetim hatayı kurulurken söyledi", caught.Error == "Cannot consume scoped service 'Shop.AppDb' from singleton 'Shop.ReportCache'.", caught.Error);
    foreach (var validate in new[] { false, true })
    {
        var solved = new TrapDemo(useFactory: true, validate);
        Check($"çözüm (denetim {validate}): her okumada yeni ve kapanan AppDb", solved.Error is null && solved.Rounds.Count == 3 && solved.Rounds.All(r => r.ReportDbClosed && r.Rows == 100) && solved.Rounds.Select(r => r.ReportDb).Distinct().Count() == 3);
    }
}

// ------------------------------------------------------------------ async / await
{
    async Task<ProductPage> Load(AwaitMode mode, Trouble trouble)
    {
        var page = new ProductPage(() => { });
        await page.RunAsync(mode, trouble);
        return page;
    }
    Call Of(ProductPage page, string key) => page.Calls.First(c => c.Key == key);
    int MostAtOnce(ProductPage page) => page.Calls.Max(a => page.Calls.Count(b => b.Started <= a.Started && a.Started < b.Ended));

    var one = await Load(AwaitMode.OneByOne, Trouble.None);
    Check("sırayla: süreler toplanır", one.Total is >= 1_780 and < 3_000, one.Total);
    Check("sırayla: aynı anda tek çağrı", MostAtOnce(one) == 1, MostAtOnce(one));
    var all = await Load(AwaitMode.Together, Trouble.None);
    Check("WhenAll: en uzun çağrı kadar", all.Total is >= 490 and < 1_200, all.Total);
    Check("WhenAll: beşi birden sürdü", MostAtOnce(all) == 5, MostAtOnce(all));
    var two = await Load(AwaitMode.AtMostTwo, Trouble.None);
    Check("SemaphoreSlim(2): en çok iki çağrı", MostAtOnce(two) == 2 && two.Total > all.Total && two.Total < one.Total, $"{MostAtOnce(two)} çağrı, {two.Total} ms");

    var failedOne = await Load(AwaitMode.OneByOne, Trouble.RateFails);
    Check("sırayla + hata: sonrakiler başlamadı", failedOne.Error == "HttpRequestException" && Of(failedOne, "reviews").State == CallState.NotStarted && Of(failedOne, "related").State == CallState.NotStarted);
    var failedAll = await Load(AwaitMode.Together, Trouble.RateFails);
    Check("WhenAll + hata: öbürlerini de bekledi", failedAll.Error == "HttpRequestException" && Of(failedAll, "stock").State == CallState.Done && failedAll.Total > Of(failedAll, "rate").Ended + 100);

    var cancelledOne = await Load(AwaitMode.OneByOne, Trouble.CancelAt600);
    Check("sırayla + vazgeçme: süren çağrı kesildi", cancelledOne.Error == "TaskCanceledException" && Of(cancelledOne, "stock").State == CallState.Cancelled && Of(cancelledOne, "rate").State == CallState.NotStarted, cancelledOne.Error);
    Check("sırayla + vazgeçme: 600 ms'de bitti", cancelledOne.Total is >= 590 and < 1_200, cancelledOne.Total);
    var cancelledTwo = await Load(AwaitMode.AtMostTwo, Trouble.CancelAt600);
    Check("en çok iki + vazgeçme: süren ikisi kesildi", cancelledTwo.Calls.Count(c => c.State == CallState.Cancelled) == 2, cancelledTwo.Calls.Count(c => c.State == CallState.Cancelled));
}

// ------------------------------------------------------------------ middleware sırası
{
    string Seen(Visit v) => $"{v.Ctx.Status}{(v.Unhandled ? "!" : "")} | {v.LogLine ?? "-"}";
    async Task Expect(string what, Layer[] order, params string[] expected)
    {
        var seen = (await Shopfront.RunAsync(order)).Select(Seen).ToArray();
        Check(what, seen.SequenceEqual(expected), string.Join("  //  ", seen));
    }
    const string Path = Shopfront.Path;
    await Expect("doğru sıra", [Layer.Log, Layer.Errors, Layer.Auth, Layer.Cache],
        $"200 | Ayşe GET {Path} → 200", $"403 | Burak GET {Path} → 403", $"500 | Ayşe GET {Path} → 500");
    await Expect("önbellek yetkiden önce: sızıntı", [Layer.Log, Layer.Errors, Layer.Cache, Layer.Auth],
        $"200 | Ayşe GET {Path} → 200", $"200 | Burak GET {Path} → 200", $"500 | Ayşe GET {Path} → 500");
    await Expect("günlük içeride: yanlış kod yazar", [Layer.Errors, Layer.Log, Layer.Auth, Layer.Cache],
        $"200 | Ayşe GET {Path} → 200", $"403 | Burak GET {Path} → 403", $"500 | Ayşe GET {Path} → 200");
    await Expect("hata yakalama en içte: yakalanmaz", [Layer.Log, Layer.Auth, Layer.Cache, Layer.Errors],
        $"200 | Ayşe GET {Path} → 200", $"403 | Burak GET {Path} → 403", $"500! | Ayşe GET {Path} → 200");
    await Expect("günlük yetkiden sonra: ret görünmez", [Layer.Errors, Layer.Auth, Layer.Log, Layer.Cache],
        $"200 | Ayşe GET {Path} → 200", "403 | -", $"500 | Ayşe GET {Path} → 200");

    var leak = await Shopfront.RunAsync([Layer.Log, Layer.Errors, Layer.Cache, Layer.Auth]);
    Check("sızıntıda Burak, Ayşe'nin siparişini görür", leak[1].Ctx.Body.Contains("Ayşe") && !leak[1].Endpoint.Entered && !leak[1].Steps[Layer.Auth].Entered);
    var right = await Shopfront.RunAsync([Layer.Log, Layer.Errors, Layer.Auth, Layer.Cache]);
    Check("adımlar: hatayı yakalama katmanı tuttu", right[2].Steps[Layer.Errors].Caught && right[2].Steps[Layer.Cache] is { Threw: true, InnerThrew: false } && right[2].Steps[Layer.Auth] is { Threw: true, InnerThrew: true });
    Check("adımlar: yetki kısa devre yaptı", right[1].Steps[Layer.Auth].ShortCircuited && !right[1].Steps[Layer.Cache].Entered);
}

// ------------------------------------------------------------------ LINQ
{
    void Expect(QueryShape shape, ReadPlan plan, bool late, int rows, params int[] result)
    {
        var demo = new QueryDemo(shape, plan, late);
        Check($"LINQ {shape}, {plan}, geç gelen {late}: {rows} satır", demo.BeforeReading == 0 && demo.SourceRows == rows && demo.Result.SequenceEqual(result), $"{demo.SourceRows} satır, {string.Join(",", demo.Result)}");
    }
    Expect(QueryShape.All, ReadPlan.Once, false, 8, 2, 4, 6, 7);
    Expect(QueryShape.All, ReadPlan.Once, true, 9, 2, 4, 6, 7, 9);
    Expect(QueryShape.All, ReadPlan.ThreeTimes, false, 2 + 8 + 8, 2, 4, 6, 7);
    Expect(QueryShape.All, ReadPlan.ListThenThreeTimes, true, 8, 2, 4, 6, 7);
    Expect(QueryShape.FirstTwo, ReadPlan.Once, false, 4, 2, 4);
    Expect(QueryShape.FirstTwo, ReadPlan.ThreeTimes, false, 2 + 4 + 4, 2, 4);
    Expect(QueryShape.TopTwo, ReadPlan.Once, false, 8, 4, 7);
    Expect(QueryShape.TopTwo, ReadPlan.Once, true, 9, 9, 4);
    var first = new QueryDemo(QueryShape.FirstTwo, ReadPlan.Once, false);
    Check("LINQ: öğeler tek tek geçer", string.Join(" ", first.Pulls.Select(p => $"{p.Stage[0]}{p.OrderId}")) == "s1 s2 w2 t2 s3 s4 w4 t4");
    var three = new QueryDemo(QueryShape.All, ReadPlan.ThreeTimes, false);
    Check("LINQ: Any ve Count sonuçları", three.HasAny && three.Count == 4);
}

// ------------------------------------------------------------------ bellek
{
    long Bytes(AllocationTopic topic, int n, string key) => Allocations.Run(topic, n).First(m => m.Key == key).Bytes;
    Check("metin: += çok daha fazla ayırır", Bytes(AllocationTopic.Text, 1_000, "plus") > 50 * Bytes(AllocationTopic.Text, 1_000, "builder"));
    Check("metin: 10 kat parça, yaklaşık 100 kat bellek", Math.Abs(Bytes(AllocationTopic.Text, 1_000, "plus") / (double)Bytes(AllocationTopic.Text, 100, "plus") - 100) < 5);
    Check("liste: kapasite verilince daha az", Bytes(AllocationTopic.List, 1_000, "sized") < Bytes(AllocationTopic.List, 1_000, "grow"));
    Check("dizi: başlık + 4 bayt × n", Bytes(AllocationTopic.List, 1_000, "array") == 24 + 4 * 1_000, Bytes(AllocationTopic.List, 1_000, "array"));
    Check("struct dizisi: 8 bayt × n", Bytes(AllocationTopic.Shape, 1_000, "struct") == 24 + 8 * 1_000, Bytes(AllocationTopic.Shape, 1_000, "struct"));
    Check("class: başlık ve adres de yer tutar", Bytes(AllocationTopic.Shape, 1_000, "class") == 24 + (8 + 24) * 1_000, Bytes(AllocationTopic.Shape, 1_000, "class"));
    Check("kutulama class kadar yer tutar", Bytes(AllocationTopic.Shape, 1_000, "boxed") == Bytes(AllocationTopic.Shape, 1_000, "class"));
}

Console.WriteLine($"{(failed == 0 ? "✓" : "✗")} {passed} kontrol geçti, {failed} kaldı  (.NET {Environment.Version})");
return failed == 0 ? 0 : 1;

static void WriteServerNumbers(string target)
{
    var code = new StringBuilder("// scripts/csharp.mjs üretti: elle değiştirme, depoda durmaz\nnamespace Garage.Csharp;\n\npublic static partial class ServerNumbers\n{\n    static partial void Fill()\n    {\n");
    foreach (var topic in Enum.GetValues<AllocationTopic>())
        foreach (var n in Allocations.Sizes(topic))
        {
            // JIT kodu ısınınca iyileştirir: ilk turlar atılır, kalanların ortancası yazılır
            var runs = Enumerable.Range(0, 60).Select(_ => Allocations.Run(topic, n)).Skip(30).ToList();
            foreach (var key in runs[0].Select(m => m.Key))
            {
                var rows = runs.Select(r => r.First(m => m.Key == key)).ToList();
                var time = rows.Select(m => m.Milliseconds).Order().ElementAt(rows.Count / 2);
                code.AppendLine(CultureInfo.InvariantCulture, $"        values[\"{topic}/{n}/{key}\"] = ({rows[^1].Bytes}, {time:0.######});");
            }
        }
    File.WriteAllText(target, code.Append("    }\n}\n").ToString());
}
