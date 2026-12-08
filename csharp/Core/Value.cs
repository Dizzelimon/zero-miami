using System.Collections;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ZeroMiami;

// Match records carry optional fields across commands, saved settings and snapshots.
// Primitive values are immutable; lists and dictionaries retain reference identity.
public sealed class V : IEnumerable<V>
{
    enum Kind { Missing, Null, Number, String, Bool, Object, List, Set, Buffer, FloatBuffer, Function }
    readonly Kind kind;
    readonly object data;
    readonly double number;
    V(Kind kind, object data = null, double number = 0) => (this.kind, this.data, this.number) = (kind, data, number);
    public static readonly V U = new(Kind.Missing), Null = new(Kind.Null);
    static readonly V Yes = new(Kind.Bool, number: 1), No = new(Kind.Bool);
    static readonly V[] Integers = Enumerable.Range(-128, 8321).Select(i => new V(Kind.Number, number: i)).ToArray();
    public static V N(double n) => n >= -128 && n <= 8192 && n == (int)n ? Integers[128 + (int)n] : new(Kind.Number, number: n);
    public static V S(string s) => new(Kind.String, s);
    public static V B(bool b) => b ? Yes : No;
    public static V F(Func<V[], V> f) => new(Kind.Function, f);
    public static V Obj() => new(Kind.Object, new Dictionary<string, V>(StringComparer.Ordinal));
    public static V Arr(params V[] a) => new(Kind.List, new List<V>(a));
    public static V Buffer(V length) => new(Kind.Buffer, new double[length.Int]);
    public static V FloatBuffer(V length) => new(Kind.FloatBuffer, new float[length.Int]);
    public static V Set(V items = null) => new(Kind.Set, items is null ? new HashSet<V>() : new HashSet<V>(items));
    Dictionary<string, V> Fields => (Dictionary<string, V>)data;
    List<V> List => (List<V>)data;
    public bool Present => kind is not (Kind.Missing or Kind.Null);
    public string TypeName => kind switch { Kind.Missing => "undefined", Kind.String => "string", Kind.Number => "number", Kind.Bool => "boolean", Kind.Function => "function", _ => "object" };
    public string Text => kind switch { Kind.Number => number.ToString("G", CultureInfo.InvariantCulture), Kind.Bool => Truth ? "true" : "false", Kind.String => (string)data, Kind.Missing => "undefined", Kind.Null => "null", Kind.List => string.Join(",", List.Select(v => v.Text)), _ => "[object Object]" };
    public double Num => kind switch { Kind.Number or Kind.Bool or Kind.Null => number, Kind.String when double.TryParse((string)data, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) => n, _ => double.NaN };
    public int Int => (int)Num;
    public float Float => (float)Num;
    public bool Truth => kind switch { Kind.Null or Kind.Missing => false, Kind.Bool or Kind.Number => number != 0 && !double.IsNaN(number), Kind.String => ((string)data).Length != 0, _ => true };
    public int Count => kind switch { Kind.List => List.Count, Kind.Buffer => ((double[])data).Length, Kind.FloatBuffer => ((float[])data).Length, Kind.String => ((string)data).Length, Kind.Set => ((HashSet<V>)data).Count, _ => 0 };
    public static implicit operator V(int n) => N(n);
    public static implicit operator V(double n) => N(n);
    public static implicit operator V(bool b) => B(b);
    public static implicit operator V(string s) => s is null ? Null : S(s);
    public V this[string key]
    {
        get => kind == Kind.Object ? Fields.GetValueOrDefault(key, U) : key == "length" ? N(Count) : U;
        set
        {
            if (kind == Kind.List && key == "length")
            {
                int count = Math.Max(0, value.Int);
                if (count < List.Count) List.RemoveRange(count, List.Count - count);
                else while (List.Count < count) List.Add(U);
            }
            else Fields[key] = value;
        }
    }
    public V this[int key]
    {
        get => kind switch { Kind.List when (uint)key < List.Count => List[key], Kind.Buffer when (uint)key < Count => N(((double[])data)[key]), Kind.FloatBuffer when (uint)key < Count => N(((float[])data)[key]), Kind.Object => this[key.ToString()], _ => U };
        set
        {
            if (kind == Kind.Buffer) ((double[])data)[key] = value.Num;
            else if (kind == Kind.FloatBuffer) ((float[])data)[key] = value.Float;
            else if (kind == Kind.Object) this[key.ToString()] = value;
            else { while (List.Count <= key) List.Add(U); List[key] = value; }
        }
    }
    public V this[V key]
    {
        get => key.kind == Kind.Number ? this[key.Int] : this[key.Text];
        set { if (key.kind == Kind.Number) this[key.Int] = value; else this[key.Text] = value; }
    }
    public static V Arg(V[] args, int i) => i < args.Length ? args[i] : U;
    public static V Default(V v, Func<V> fallback) => v?.kind is null or Kind.Missing ? fallback() : v;
    public static V Coalesce(V v, Func<V> fallback) => v.Present ? v : fallback();
    public V Call(params V[] a) => ((Func<V[], V>)data)(a);
    public static V AsText(V v) => S(v.Text);
    public static V AsBool(V v) => B(v.Truth);
    public static V AsNumber(V v) => N(v.Num);
    public static V Finite(V v) => B(v.kind == Kind.Number && double.IsFinite(v.number));
    public static V operator +(V a, V b) => a.kind == Kind.String || b.kind == Kind.String ? S(a.Text + b.Text) : N(a.Num + b.Num);
    public static V operator -(V a, V b) => N(a.Num - b.Num);
    public static V operator -(V a) => N(-a.Num);
    public static V operator *(V a, V b) => N(a.Num * b.Num);
    public static V operator /(V a, V b) => N(a.Num / b.Num);
    public static V operator %(V a, V b) => N(a.Num % b.Num);
    public static V operator ++(V a) => N(a.Num + 1);
    public static bool operator >(V a, V b) => a.Num > b.Num;
    public static bool operator <(V a, V b) => a.Num < b.Num;
    public static bool operator >=(V a, V b) => a.Num >= b.Num;
    public static bool operator <=(V a, V b) => a.Num <= b.Num;
    public static bool operator true(V a) => a.Truth;
    public static bool operator false(V a) => !a.Truth;
    public static V operator &(V a, V b) => a.Truth ? b : a;
    public static V operator |(V a, V b) => a.Truth ? a : b;
    public static bool operator ==(V a, V b) => a is null ? b is null : b is not null && a.kind == b.kind && (a.kind switch
    {
        Kind.Number or Kind.Bool => a.number == b.number,
        Kind.String => (string)a.data == (string)b.data,
        _ => ReferenceEquals(a, b)
    });
    public static bool operator !=(V a, V b) => !(a == b);
    public override bool Equals(object obj) => obj is V other && this == other;
    public override int GetHashCode() => kind switch { Kind.Number or Kind.Bool => number.GetHashCode(), Kind.String => ((string)data).GetHashCode(), _ => base.GetHashCode() };
    public V With(string key, V v) { this[key] = v; return this; }
    public V Merge(V other) { if (other.kind == Kind.Object) foreach (var (k, v) in other.Fields) this[k] = v; return this; }
    public V Append(V v) { List.Add(v); return this; }
    public V Extend(V v) { List.AddRange(v); return this; }
    public static V assign(V a, V b) => a.Merge(b);
    public static V isArray(V a) => B(a.kind == Kind.List);
    public static V values(V a) => Arr(a.Fields.Values.ToArray());
    public static V entries(V a) => Arr(a.Fields.Select(p => Arr(S(p.Key), p.Value)).ToArray());
    public static V from(V a, V f = null)
    {
        if (f is null) return Arr(a.ToArray());
        return Arr(Enumerable.Range(0, a["length"].Int).Select(i => f.Call(a[i], i)).ToArray());
    }
    public V add(V v) { ((HashSet<V>)data).Add(v); return this; }
    public V has(V v) => B(kind == Kind.Set ? ((HashSet<V>)data).Contains(v) : Fields.ContainsKey(v.Text));
    public V delete(V v) => B(kind == Kind.Set ? ((HashSet<V>)data).Remove(v) : Fields.Remove(v.Text));
    public V get(V v) => this[v];
    public V set(V k, V v) { this[k] = v; return this; }
    public V push(params V[] a) { List.AddRange(a); return N(Count); }
    public V pop() { if (Count == 0) return U; var v = List[^1]; List.RemoveAt(Count - 1); return v; }
    public V shift() { if (Count == 0) return U; var v = List[0]; List.RemoveAt(0); return v; }
    public V unshift(V v) { List.Insert(0, v); return N(Count); }
    public V reverse() { List.Reverse(); return this; }
    public V sort(V f) { var sorted = List.OrderBy(v => v, Comparer<V>.Create((a, b) => Math.Sign(f.Call(a, b).Num))).ToArray(); List.Clear(); List.AddRange(sorted); return this; }
    public V includes(V v) => B(kind == Kind.String ? Text.Contains(v.Text) : List.Contains(v));
    public V indexOf(V v) => N(List.IndexOf(v));
    public V find(V f) => List.FirstOrDefault(v => f.Call(v).Truth) ?? U;
    public V findIndex(V f) => N(List.FindIndex(v => f.Call(v).Truth));
    public V some(V f) => B(List.Exists(v => f.Call(v).Truth));
    public V filter(V f) => Arr(List.Where((v, i) => f.Call(v, i).Truth).ToArray());
    public V map(V f) => Arr(List.Select((v, i) => f.Call(v, i)).ToArray());
    public V forEach(V f) { for (int i = 0; i < Count; i++) f.Call(this[i], i); return U; }
    int Bound(int i) => Math.Clamp(i < 0 ? Count + i : i, 0, Count);
    public V slice(V start = null, V end = null) { int i = Bound(start?.Int ?? 0), n = Math.Max(0, Bound(end?.Int ?? Count) - i); return kind == Kind.String ? S(Text.Substring(i, n)) : Arr(List.GetRange(i, n).ToArray()); }
    public V splice(V start, V count) { int i = Bound(start.Int), n = Math.Clamp(count.Int, 0, Count - i); var r = List.GetRange(i, n); List.RemoveRange(i, n); return Arr(r.ToArray()); }
    public V fill(V value) { if (kind == Kind.FloatBuffer) Array.Fill((float[])data, value.Float); else Array.Fill((double[])data, value.Num); return this; }
    public V trim() => S(Text.Trim());
    public V replace(string pattern, V replacement) => S(Regex.Replace(Text, pattern, replacement.Text));
    public V split(V delimiter) => Arr(Text.Split(delimiter.Text).Select(S).ToArray());
    public V toFixed(V digits) => S(Num.ToString("F" + digits.Int, CultureInfo.InvariantCulture));
    public IEnumerator<V> GetEnumerator() => kind switch { Kind.List => List.GetEnumerator(), Kind.Set => ((HashSet<V>)data).GetEnumerator(), _ => Enumerable.Empty<V>().GetEnumerator() };
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    public static V Parse(V json) { using var doc = JsonDocument.Parse(json.Text); return Read(doc.RootElement); }
    public static V Read(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.Array => Arr(e.EnumerateArray().Select(Read).ToArray()),
        JsonValueKind.Object => e.EnumerateObject().Aggregate(Obj(), (o, p) => o.With(p.Name, Read(p.Value))),
        JsonValueKind.Number => N(e.GetDouble()),
        JsonValueKind.String => S(e.GetString()),
        JsonValueKind.True => Yes,
        JsonValueKind.False => No,
        _ => Null
    };
    public object Plain() => kind switch { Kind.Object => Fields.Where(p => p.Value.kind is not (Kind.Missing or Kind.Function)).ToDictionary(p => p.Key, p => p.Value.Plain()), Kind.List => List.Select(v => v.Plain()).ToArray(), Kind.Number => double.IsFinite(number) ? number : null, Kind.Bool => Truth, Kind.String => data, Kind.Set => new object(), _ => null };
    public static V JsonString(V v) => S(JsonSerializer.Serialize(v.Plain()));
}
internal sealed class Heap
{
    // Use the same tie ordering for equal-cost tiles on desktop and in reference replays.
    readonly List<(V item, double cost)> nodes = new();
    public V this[string key] => V.N(nodes.Count);
    public void push(V item, V cost)
    {
        int i = nodes.Count;
        nodes.Add((item, cost.Num));
        while (i > 0)
        {
            int parent = (i - 1) / 2;
            if (nodes[parent].cost <= cost.Num) break;
            nodes[i] = nodes[parent]; i = parent;
        }
        nodes[i] = (item, cost.Num);
    }
    public V pop()
    {
        var first = nodes[0]; var last = nodes[^1]; nodes.RemoveAt(nodes.Count - 1);
        if (nodes.Count == 0) return first.item;
        int i = 0;
        while (true)
        {
            int left = 2 * i + 1, right = left + 1, smallest = i;
            if (left < nodes.Count && nodes[left].cost < nodes[smallest].cost) smallest = left;
            if (right < nodes.Count && nodes[right].cost < nodes[smallest].cost) smallest = right;
            if (smallest == i) break;
            nodes[i] = nodes[smallest]; i = smallest;
        }
        nodes[i] = last;
        return first.item;
    }
}
public static class Calc
{
    public static V floor(V x) => V.N(Math.Floor(x.Num));
    public static V ceil(V x) => V.N(Math.Ceiling(x.Num));
    public static V round(V x) => V.N(Math.Floor(x.Num + .5));
    public static V sign(V x) => V.N(Math.Sign(x.Num));
    public static V abs(V x) => V.N(Math.Abs(x.Num));
    public static V sin(V x) => V.N(Math.Sin(x.Num));
    public static V cos(V x) => V.N(Math.Cos(x.Num));
    public static V exp(V x) => V.N(Math.Exp(x.Num));
    public static V atan2(V y, V x) => V.N(Math.Atan2(y.Num, x.Num));
    public static V hypot(V x, V y) => V.N(Math.Sqrt(x.Num * x.Num + y.Num * y.Num));
    public static V min(V a, V b) => V.N(Math.Min(a.Num, b.Num));
    public static V max(V a, V b) => V.N(Math.Max(a.Num, b.Num));
    public static V min(params V[] v) => V.N(v.Min(x => x.Num));
    public static V max(params V[] v) => V.N(v.Max(x => x.Num));
}
