interface ConfigurationPreview {
    conditions: string[];
    observed: string[][];
    coded: string[][];
    frequency: number[];
    cumulative: number[];
    exclude: number[];
    minimum: number;
}

const headings: Record<string, string[]> = {
    "Review configurations": ["Exclude", "Row", "Cases", "Cum. %", "Observed", "Interpreted", "Below minimum", "Cancel", "Apply"],
    "Revizuiește configurațiile": ["Exclude", "Rând", "Cazuri", "% cum.", "Observate", "Interpretate", "Sub prag", "Anulează", "Aplică"],
    "Konfigurationen prüfen": ["Ausschließen", "Zeile", "Fälle", "Kum. %", "Beobachtet", "Interpretiert", "Unter Minimum", "Abbrechen", "Anwenden"],
    "Examiner les configurations": ["Exclure", "Ligne", "Cas", "% cum.", "Observées", "Interprétées", "Sous le seuil", "Annuler", "Appliquer"],
    "Revisar configuraciones": ["Excluir", "Fila", "Casos", "% acum.", "Observadas", "Interpretadas", "Bajo el mínimo", "Cancelar", "Aplicar"],
    "Przejrzyj konfiguracje": ["Wyklucz", "Wiersz", "Przypadki", "% skum.", "Obserwowane", "Interpretowane", "Poniżej minimum", "Anuluj", "Zastosuj"],
    "Έλεγχος διαμορφώσεων": ["Εξαίρεση", "Γραμμή", "Περιπτώσεις", "Σωρ. %", "Παρατηρημένες", "Ερμηνευμένες", "Κάτω από το όριο", "Ακύρωση", "Εφαρμογή"]
};

export const selectConfigurationExclusions = function(
    button: HTMLElement | null, payload: Record<string, unknown>
): Promise<string | null> {
    if (!button || !Array.isArray(payload.observed)) throw new Error("Configuration preview unavailable.");
    const preview = payload as unknown as ConfigurationPreview;
    const doc = button.ownerDocument;
    const title = button.textContent?.trim() || "Review configurations";
    const [exclude, row, cases, cumulative, observed, interpreted, below, cancel, apply] =
        headings[title] || headings["Review configurations"];

    const dialog = doc.createElement("dialog");
    dialog.className = "qca-configuration-review";
    dialog.setAttribute("aria-label", title);
    const style = doc.createElement("style");
    style.textContent = `
        .qca-configuration-review { box-sizing: border-box; width: max-content; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); padding: 12px; border: 1px solid #aaa; border-radius: 5px; font: inherit; color: CanvasText; background: Canvas; }
        .qca-configuration-review[open] { display: flex; flex-direction: column; gap: 8px; }
        .qca-configuration-review::backdrop { background: rgb(0 0 0 / 22%); }
        .qca-configuration-review h2 { margin: 0; font-size: 1.15em; }
        .qca-configuration-review section { min-height: 0; overflow: auto; }
        .qca-configuration-review table { border-spacing: 0; font-variant-numeric: tabular-nums; }
        .qca-configuration-review thead { position: sticky; top: 0; background: Canvas; }
        .qca-configuration-review td, .qca-configuration-review th { border-bottom: 1px solid #aaa6; padding: 3px 6px; white-space: nowrap; text-align: center; }
        .qca-configuration-review .group { border-inline-start: 1px solid #aaa; }
        .qca-configuration-review footer { display: flex; justify-content: flex-end; gap: 8px; }
    `;
    const heading = doc.createElement("h2");
    heading.textContent = title;
    const viewport = doc.createElement("section");
    const table = doc.createElement("table");
    viewport.append(table);
    const head = table.createTHead();
    const groups = head.insertRow();
    const names = head.insertRow();
    const header = (parent: HTMLTableRowElement, label: string) => {
        const cell = doc.createElement("th");
        cell.textContent = label;
        parent.append(cell);
        return cell;
    };
    for (const label of [exclude, row, cases, cumulative]) header(groups, label).rowSpan = 2;
    for (const label of [observed, interpreted]) {
        const group = header(groups, label);
        group.colSpan = preview.conditions.length;
        group.className = "group";
        preview.conditions.forEach((name, i) => {
            if (i === 0) header(names, name).className = "group";
            else header(names, name);
        });
    }

    const body = table.createTBody();
    const excluded = new Set(preview.exclude);
    const checks = preview.observed.map((values, i) => {
        const tr = body.insertRow();
        const checkbox = doc.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = excluded.has(i + 1);
        checkbox.setAttribute("aria-label", exclude + " " + row + " " + (i + 1));
        tr.insertCell().append(checkbox);
        tr.insertCell().textContent = String(i + 1);
        const n = preview.frequency[i];
        tr.insertCell().textContent = n < preview.minimum ? n + " (" + below + ")" : String(n);
        tr.insertCell().textContent = (100 * preview.cumulative[i]).toFixed(1);
        for (const group of [values, preview.coded[i]]) {
            group.forEach((value, j) => {
                const cell = tr.insertCell();
                cell.textContent = value;
                if (!j) cell.className = "group";
            });
        }
        return checkbox;
    });

    const footer = doc.createElement("footer");
    const cancelButton = doc.createElement("button");
    cancelButton.textContent = cancel;
    cancelButton.onclick = () => dialog.close();
    const applyButton = doc.createElement("button");
    applyButton.textContent = apply;
    applyButton.onclick = () => dialog.close("apply");
    footer.append(cancelButton, applyButton);
    dialog.append(style, heading, viewport, footer);
    doc.body.append(dialog);
    return new Promise(resolve => {
        dialog.addEventListener("close", () => {
            dialog.remove();
            if (dialog.returnValue !== "apply") {
                resolve(null);
                return;
            }
            const rows = checks.flatMap((checkbox, i) => checkbox.checked ? [i + 1] : []);
            resolve(rows.join(", "));
        }, { once: true });
        dialog.showModal();
    });
};
