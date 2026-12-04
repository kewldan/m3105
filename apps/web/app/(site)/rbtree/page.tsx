import type { Metadata } from "next";

import { PageHeader } from "@/components/site/page-header";
import { Sandbox } from "@/components/site/rbtree/sandbox";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Песочница красно-чёрных деревьев",
  description:
    "Интерактивная песочница красно-чёрных деревьев: перетаскивание узлов, повороты, пошаговая вставка и удаление с разбором случаев балансировки, проверка инварианта и задачи.",
  path: "/rbtree",
});

export default function RbTreePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Инструменты"
        title="КЧ-песочница"
        description="Вставка и удаление по шагам с разбором случаев, ручные повороты и перекраска, проверка инварианта. Дерево сохраняется в вашем браузере, «?» — горячие клавиши."
      />
      <Sandbox />
    </div>
  );
}
