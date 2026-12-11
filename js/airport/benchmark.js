const integer = new Intl.NumberFormat("tr-TR");
const decimal = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 3 });

export function connectBenchmark(panel) {
  const dialog = panel.querySelector(".benchmark-dialog");
  const form = dialog.querySelector(".benchmark-controls");
  const size = form.elements.size;
  const start = form.querySelector("button");
  const status = dialog.querySelector(".benchmark-status");
  const results = new Map();
  let running = false;

  panel.querySelector(".tower-benchmark").addEventListener("click", () => dialog.showModal());
  dialog.querySelector(".benchmark-close").addEventListener("click", () => dialog.close());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (running) return;

    const count = Number(size.value);
    running = true;
    start.disabled = size.disabled = true;
    status.textContent = `${integer.format(count)} uçuş ölçülüyor…`;
    try {
      const response = await fetch("./api/benchmark?" + new URLSearchParams({ size: count }));
      if (!response.ok) throw new Error("Benchmark request failed");
      const data = await response.json();
      results.set(count, data);
      for (const [sampleSize, sample] of results) {
        for (const [method, values] of Object.entries(sample.results)) {
          const row = dialog.querySelector(`[data-size="${sampleSize}"][data-method="${method}"]`);
          row.cells[2].textContent = integer.format(values.comparisons);
          row.cells[3].textContent = decimal.format(values.milliseconds) + " ms";
        }
      }
      status.textContent = `${integer.format(count)} uçuşta iki yapı da aynı pist sırasını üretti.`;
    } catch {
      status.textContent = "Ölçüm tamamlanamadı. Tekrar çalıştırabilirsin.";
    } finally {
      running = false;
      start.disabled = size.disabled = false;
    }
  });
}
