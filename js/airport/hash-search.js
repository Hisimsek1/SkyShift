function destination(value) {
  if ("heapIndex" in value) return `Heap indisi ${value.heapIndex}`;
  return `${value.flightId} düğümü · Önceki ${value.prev ?? "∅"} · Sonraki ${value.next ?? "∅"}`;
}

export function connectHashSearch(panel, queue) {
  const dialog = panel.querySelector(".hash-dialog");
  const form = dialog.querySelector("form");
  const submit = form.querySelector('[type="submit"]');
  const replay = dialog.querySelector(".hash-replay");
  const buckets = dialog.querySelector(".hash-buckets");
  const label = dialog.querySelector(".hash-step");
  const result = dialog.querySelector(".hash-result");
  const context = dialog.querySelector(".hash-context");
  let timer;
  let generation = 0;
  let data;
  let mode;

  function stop() {
    clearTimeout(timer);
    generation += 1;
  }

  function showSnapshot(snapshot) {
    stop();
    data = snapshot?.hashIndex;
    mode = snapshot?.mode;
    replay.disabled = true;
    submit.disabled = !data;
    result.textContent = "";
    label.textContent = data ? "Bir uçuş kodu girerek aramayı başlat." :
      "Hash indeksini incelemek için kulede Heap veya Sıralı çift bağlı listeyi seç.";
    context.textContent = data
      ? `${snapshot.time} sn · ${data.kind === "heap" ? "Uçuş kodu → heap indisi" : "Uçuş kodu → bağlı liste düğümü"} · ${data.buckets.length} kova. Aynı kovaya düşen kayıtlar zincir halinde aranır.`
      : "FIFO ve sırasız dizi, pist sıralaması için hash indeksi kullanmıyor.";
    const rows = (data?.buckets ?? []).map((chain, index) => {
      const row = document.createElement("div");
      row.className = "hash-bucket";
      const number = document.createElement("strong");
      number.textContent = `Kova ${index}`;
      row.append(number);
      for (const entry of chain) {
        const node = document.createElement("span");
        node.className = "hash-entry";
        node.textContent = entry.key;
        node.title = destination(entry.value);
        row.append(node);
      }
      if (!chain.length) row.append("∅");
      return row;
    });
    buckets.replaceChildren(...rows);
  }

  function play() {
    stop();
    result.textContent = "";
    let index = 0;
    function advance() {
      const step = data.steps[index++];
      if (!dialog.open || !step) return;
      for (const item of buckets.querySelectorAll(".hash-active, .hash-match")) {
        item.classList.remove("hash-active", "hash-match");
      }
      let text;
      if (step.action === "hash") {
        text = `“${step.char}” · (${step.previous} × 31 + ${step.unicode}) mod ${data.buckets.length} = ${step.bucket}`;
      } else {
        const row = buckets.children[data.bucket];
        row.classList.add("hash-active");
        buckets.scrollTop = row.offsetTop - buckets.offsetTop - 8;
        if (step.action === "bucket") text = `Hash hesabı tamamlandı → Kova ${data.bucket}`;
        if (step.action === "compare") {
          row.querySelectorAll(".hash-entry")[step.index].classList.add(step.match ? "hash-match" : "hash-active");
          text = `${step.key} ile ${data.query} karşılaştırılıyor · ${step.match ? "Eşleşti" : "Zincirdeki sonraki kayda geçiliyor"}`;
        }
        if (step.action === "found") {
          row.querySelectorAll(".hash-entry")[data.buckets[data.bucket].findIndex(entry => entry.key === data.query)].classList.add("hash-match");
          text = `${data.query} bulundu`;
          result.textContent = destination(data.result);
        }
        if (step.action === "missing") {
          text = `${data.query} bu indekste bulunamadı`;
          result.textContent = "Bu uçuş şu anda pist kuyruğunda olmayabilir. Arama anındaki kova zinciri tamamen kontrol edildi.";
        }
      }
      label.textContent = `${index}/${data.steps.length} · ${text}`;
      timer = setTimeout(advance, 650);
    }
    advance();
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    stop();
    const request = generation;
    replay.disabled = true;
    submit.disabled = true;
    label.textContent = "Python hash indeksinde aranıyor…";
    result.textContent = "";
    try {
      const snapshot = await queue.searchHash(form.elements.flight.value.trim().toUpperCase());
      if (request !== generation || !dialog.open) return;
      showSnapshot(snapshot);
      replay.disabled = false;
      play();
    } catch {
      if (request !== generation) return;
      label.textContent = "Arama tamamlanamadı. Tekrar deneyebilirsin.";
    } finally {
      if (dialog.open) submit.disabled = !data;
    }
  });
  replay.addEventListener("click", play);
  panel.querySelector(".tower-hash").addEventListener("click", () => {
    showSnapshot(queue.getSnapshot());
    dialog.showModal();
  });
  dialog.querySelector(".hash-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", stop);
  queue.subscribe(state => {
    if (dialog.open && state.mode !== mode) showSnapshot(state.snapshot);
  });
  return () => { stop(); dialog.close(); };
}
