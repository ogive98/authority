import { Suspense } from "react";
import { DocEditor, DocEditorLoadingFallback } from "@/components/editor/doc-editor";

export default function EditorPage() {
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
    <Suspense fallback={<DocEditorLoadingFallback />}>
      <DocEditor />
    </Suspense>
    </div>
  );
}
