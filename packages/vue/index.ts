import {
  defineComponent,
  h,
  ref,
  onMounted,
  onBeforeUnmount,
  watch,
  toRaw,
  type PropType,
} from "vue";
import { createEditor, type Options, type Doc } from "../core";
export const Editor = defineComponent({
  props: {
    modelValue: Object as PropType<Doc>,
    options: Object as PropType<Options>,
    readOnly: Boolean,
  },
  emits: ["update:modelValue", "change"],
  setup(p, { emit, expose }) {
    const host = ref<HTMLElement>();
    let api: ReturnType<typeof createEditor>;
    onMounted(() => {
      api = createEditor(host.value!, {
        ...p.options,
        value: toRaw(p.modelValue),
        readOnly: p.readOnly,
        onChange: (doc, origin) => {
          emit("update:modelValue", doc);
          emit("change", doc, origin);
        },
      });
    });
    watch(
      () => p.modelValue,
      (d) => {
        if (d) api?.setJSON(toRaw(d), true);
      },
    );
    watch(
      () => p.readOnly,
      (r) => api?.setReadonly(r),
    );
    onBeforeUnmount(() => api?.destroy());
    expose({
      get instance() {
        return api;
      },
    });
    return () => h("div", { ref: host });
  },
});
