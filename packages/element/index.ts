import { createEditor, type Options, type Doc } from "../core";
export class InkEditor extends HTMLElement {
  static observedAttributes = ["readonly"];
  options: Options = {};
  instance?: ReturnType<typeof createEditor>;
  private data?: Doc;
  set value(d: Doc) {
    this.data = d;
    this.instance?.setJSON(d, true);
  }
  get value(): Doc | undefined {
    return this.instance?.getJSON() || this.data;
  }
  connectedCallback() {
    this.instance = createEditor(
      this.shadowRoot || this.attachShadow({ mode: "open" }),
      {
        ...this.options,
        value: this.data || this.options.value,
        readOnly: this.hasAttribute("readonly") || this.options.readOnly,
        onChange: (detail, origin) => {
          this.options.onChange?.(detail, origin);
          this.dispatchEvent(
            new CustomEvent("change", { detail, bubbles: true }),
          );
        },
      },
    );
  }
  disconnectedCallback() {
    this.data = this.value;
    this.instance?.destroy();
    this.instance = undefined;
  }
  attributeChangedCallback() {
    this.instance?.setReadonly(this.hasAttribute("readonly"));
  }
}
if (!customElements.get("ink-editor"))
  customElements.define("ink-editor", InkEditor);
