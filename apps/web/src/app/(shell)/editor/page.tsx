import { Suspense } from "react";
import { DocEditor, DocEditorLoadingFallback } from "@/components/editor/doc-editor";

export default function EditorPage() {
  return (
    <Suspense fallback={<DocEditorLoadingFallback />}>
      <DocEditor />
    </Suspense>
  );
}
