import {
  createElement,
  forwardRef,
  useLayoutEffect,
  useRef,
  useImperativeHandle,
} from "react";
import { createEditor, type Options } from "../core";
type Api = ReturnType<typeof createEditor>;
export const Editor = forwardRef<Api, Options>(function Editor(props, ref) {
  const host = useRef<HTMLDivElement>(null),
    api = useRef<Api | null>(null),
    latest = useRef(props);
  latest.current = props;
  useLayoutEffect(() => {
    const instance = createEditor(host.current!, {
      ...props,
      onChange: (...args) => latest.current.onChange?.(...args),
    });
    api.current = instance;
    return () => instance.destroy();
  }, []);
  useImperativeHandle(ref, () => api.current!, []);
  useLayoutEffect(() => {
    if (props.value) api.current?.setJSON(props.value, true);
  }, [props.value]);
  useLayoutEffect(
    () => api.current?.setReadonly(!!props.readOnly),
    [props.readOnly],
  );
  return createElement("div", { ref: host });
});
