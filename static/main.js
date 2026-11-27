/* CloudCloset interface. All wardrobe data comes from the AWS API. */

const categories = ["Top", "Bottom", "Shoes"];
const $ = (id) => document.getElementById(id);

let items = [];
let activeFilter = "All";
let editId = null;
let selectedFile = null;
let selectedData = null;
let apiUrl = "";

async function loadConfig() {
  try {
    const response = await fetch("/api/config");
    if (!response.ok) {
      throw new Error(`Configuration request failed (${response.status}).`);
    }

    const config = await response.json();
    if (!config.apiUrl) {
      throw new Error("API_URL is empty in .env.");
    }

    apiUrl = config.apiUrl.replace(/\/$/, "");
  } catch (error) {
    throw new Error(
      [
        `Could not load AWS configuration: ${error.message}`,
        "Start the app with python3 server.py and open http://localhost:8000.",
      ].join(" "),
    );
  }
}

async function request(path, options = {}) {
  if (!apiUrl) {
    throw new Error("AWS configuration has not loaded. Start the app at http://localhost:8000.");
  }

  const response = await fetch(`${apiUrl}${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status}).`);
  }

  return data;
}

function hashColor(value) {
  let hash = 0;
  for (const character of value) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return `hsl(${hash % 360} 22% 48%)`;
}

function pickRandom(category) {
  const matchingItems = items.filter((item) => item.category === category);
  if (!matchingItems.length) return null;

  return matchingItems[Math.floor(Math.random() * matchingItems.length)];
}

function escapeHtml(value) {
  const entities = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  return String(value ?? "").replace(/[&<>"']/g, (character) => entities[character]);
}

function setImageFallback(image) {
  image.onerror = () => {
    image.onerror = null;
    image.src = "/image-unavailable.svg";
  };
}

function renderGarment(item) {
  const name = escapeHtml(item.name || item.category);
  const category = escapeHtml(item.category);
  const itemId = escapeHtml(item.item_id);

  return `
    <article class="garment">
      <img src="${escapeHtml(item.image_url)}" alt="${name}" />
      <div class="garmentbody">
        <div class="garmentcat">${category}</div>
        <div class="garmentname" title="${name}">${name}</div>
        <div class="garmentactions">
          <button
            class="icon-action edit-action"
            data-edit="${itemId}"
            aria-label="Edit ${name}"
            title="Edit item">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
            </svg>
          </button>
          <button
            class="icon-action delete-action"
            data-delete="${itemId}"
            aria-label="Remove ${name}"
            title="Remove item">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" />
            </svg>
          </button>
        </div>
      </div>
    </article>`;
}

function renderWardrobe() {
  const visibleItems =
    activeFilter === "All"
      ? items
      : items.filter((item) => item.category === activeFilter);

  $("itemCount").textContent = `${items.length} pieces in your wardrobe`;
  $("filters").innerHTML = ["All", ...categories]
    .map(
      (category) => `
        <button
          class="filter ${activeFilter === category ? "active" : ""}"
          data-filter="${category}">
          ${category}
        </button>`,
    )
    .join("");

  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.onclick = () => {
      activeFilter = button.dataset.filter;
      renderWardrobe();
    };
  });

  $("wardrobe").innerHTML = visibleItems.length
    ? visibleItems.map(renderGarment).join("")
    : '<div class="empty">No pieces in this category yet.</div>';

  document.querySelectorAll("#wardrobe img").forEach(setImageFallback);
  document.querySelectorAll("[data-edit]").forEach((button) => {
    button.onclick = () => openEdit(button.dataset.edit);
  });
  document.querySelectorAll("[data-delete]").forEach((button) => {
    button.onclick = () => removeItem(button.dataset.delete);
  });
}

function renderOutfitPart(category, item) {
  if (!item) {
    return `
      <div class="part">
        <div class="thumb" style="display: grid; place-items: center">＋</div>
        <div>
          <div class="partlabel">${category}</div>
          <div class="partname">Add a ${category.toLowerCase()}</div>
        </div>
      </div>`;
  }

  const name = escapeHtml(item.name || category);
  return `
    <div class="part">
      <img class="thumb" src="${escapeHtml(item.image_url)}" alt="${name}" />
      <div>
        <div class="partlabel">${category}</div>
        <div class="partname">${name}</div>
      </div>
      <button
        class="btn secondary small swap-button"
        title="Choose another ${category}"
        aria-label="Choose another ${category}"
        data-swap="${category}">
        <span aria-hidden="true">⟳</span>
      </button>
    </div>`;
}

function renderLook(outfit) {
  const parts = [
    { category: "Top", item: outfit.top, className: "tryon-top", alt: "Top preview" },
    {
      category: "Bottom",
      item: outfit.bottom,
      className: "tryon-bottom",
      alt: "Bottom preview",
    },
    {
      category: "Shoes",
      item: outfit.shoes,
      className: "tryon-shoes",
      alt: "Shoes preview",
    },
  ];

  parts.forEach(({ category, item }) => {
    const color = item?.color || hashColor(item?.name || "missing");
    document.documentElement.style.setProperty(`--${category.toLowerCase()}`, color);
  });

  $("stage").innerHTML = `
    <div class="tryon-composition">
      ${parts
        .map(
          ({ item, className, alt }) => `
            <div class="${className}">
              ${item ? `<img src="${escapeHtml(item.image_url)}" alt="${alt}" />` : ""}
            </div>`,
        )
        .join("")}
    </div>`;
  $("lookparts").innerHTML = parts
    .map(({ category, item }) => renderOutfitPart(category, item))
    .join("");

  document.querySelectorAll("#lookparts img, #stage img").forEach(setImageFallback);
  document.querySelectorAll("[data-swap]").forEach((button) => {
    button.onclick = () => {
      const category = button.dataset.swap;
      const replacement = pickRandom(category);
      if (!replacement) return;

      renderLook({
        ...outfit,
        [category.toLowerCase()]: replacement,
      });
    };
  });
}

async function generateOutfit() {
  try {
    renderLook(await request("/outfit"));
  } catch (error) {
    showToast(error.message);
  }
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2400);
}

function setStatus(message, isError = false) {
  $("status").textContent = message;
  $("status").className = `status${isError ? " error" : ""}`;
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function validateImage(file) {
  if (!file) return false;
  if (file.size > 4 * 1024 * 1024) {
    setStatus("Image must be 4 MB or smaller.", true);
    return false;
  }
  if (!(["image/jpeg", "image/png"].includes(file.type))) {
    setStatus("Choose a JPEG or PNG image.", true);
    return false;
  }
  return true;
}

$("drop").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!validateImage(file)) return;

  selectedFile = file;
  selectedData = await readFile(file);
  $("preview").src = selectedData;
  $("preview").hidden = false;
  $("dropHint").hidden = true;
};

$("add").onclick = async () => {
  if (!selectedData || !selectedFile) {
    setStatus("Choose a photo first.", true);
    return;
  }

  const title = $("itemName").value.trim();
  if (!title) {
    $("itemName").focus();
    setStatus("Enter an item title before adding this piece.", true);
    return;
  }

  const button = $("add");
  button.disabled = true;
  try {
    const result = await request("/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image: selectedData.split(",")[1],
        category: $("category").value,
        name: title,
        content_type: selectedFile.type,
      }),
    });

    items.unshift(result.item);
    renderWardrobe();
    await generateOutfit();
    setStatus(`Added ${title} to your wardrobe.`);
    selectedData = null;
    selectedFile = null;
    $("file").value = "";
    $("preview").hidden = true;
    $("dropHint").hidden = false;
    $("itemName").value = "";
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
};

function openEdit(id) {
  const item = items.find((entry) => entry.item_id === id);
  if (!item) return;

  editId = id;
  $("editImage").src = item.image_url;
  $("editName").value = item.name || "";
  $("editCategory").value = item.category;
  $("editFile").value = "";
  $("editModal").classList.add("open");
}

$("cancelEdit").onclick = () => $("editModal").classList.remove("open");
$("editFile").onchange = async () => {
  const file = $("editFile").files[0];
  if (!file) return;
  if (!validateImage(file)) {
    $("editFile").value = "";
    showToast("Choose a JPEG or PNG image up to 4 MB.");
    return;
  }

  $("editImage").src = await readFile(file);
};

$("saveEdit").onclick = async () => {
  const title = $("editName").value.trim();
  if (!title) {
    $("editName").focus();
    showToast("Item title is required.");
    return;
  }

  const update = { name: title, category: $("editCategory").value };
  const replacement = $("editFile").files[0];
  try {
    if (replacement) {
      const imageData = await readFile(replacement);
      const result = await request("/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_id: editId,
          image: imageData.split(",")[1],
          ...update,
          content_type: replacement.type,
        }),
      });
      items = items.map((item) => (item.item_id === editId ? result.item : item));
    } else {
      const result = await request(`/wardrobe/${encodeURIComponent(editId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(update),
      });
      items = items.map((item) =>
        item.item_id === editId ? result.item : item,
      );
    }

    renderWardrobe();
    $("editModal").classList.remove("open");
    await generateOutfit();
    showToast("Wardrobe item updated.");
  } catch (error) {
    showToast(error.message);
  }
};

async function removeItem(id) {
  if (!confirm("Remove this piece from your wardrobe?")) return;

  try {
    await request(`/wardrobe/${encodeURIComponent(id)}`, { method: "DELETE" });
    items = items.filter((item) => item.item_id !== id);
    renderWardrobe();
    await generateOutfit();
  } catch (error) {
    showToast(error.message);
  }
}

$("generate").onclick = generateOutfit;

async function initializeApp() {
  try {
    await loadConfig();
    const wardrobe = await request("/wardrobe");
    items = wardrobe.items || [];
    renderWardrobe();
    await generateOutfit();
  } catch (error) {
    showToast(error.message);
    setStatus(error.message, true);
  }
}

initializeApp();
