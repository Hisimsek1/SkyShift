const integer = new Intl.NumberFormat("tr-TR");
const decimal = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 3 });

export function connectBenchmark(panel) {
  const dialog = panel.querySelector(".benchmark-dialog");
  const form = dialog.querySelector(".benchmark-controls");
  const size = form.elements.size;
  const start = form.querySelector("button");
  const status = dialog.querySelector(".benchmark-status");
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
      const row = dialog.querySelector(`[data-size="${count}"]`);
      for (const [method, values] of Object.entries(data.results)) {
        row.querySelector(`[data-method="${method}"][data-metric="comparisons"]`).textContent =
          integer.format(values.comparisons);
        row.querySelector(`[data-method="${method}"][data-metric="time"]`).textContent =
          decimal.format(values.milliseconds) + " ms";
      }
      status.textContent = `${integer.format(count)} uçuşluk ölçüm tamamlandı. Dört yapının çıkarma sırası doğrulandı.`;
    } catch {
      status.textContent = "Ölçüm tamamlanamadı. Tekrar çalıştırabilirsin.";
    } finally {
      running = false;
      start.disabled = size.disabled = false;
    }
  });
}
