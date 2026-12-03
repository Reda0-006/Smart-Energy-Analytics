import { createFileRoute } from "@tanstack/react-router";
import { TwinApp } from "@/twin/TwinApp";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Smart Energy Analytics — Jumeau numérique de la Tour Orion" },
      {
        name: "description",
        content: "Plateforme Big Data de surveillance et de prédiction de la consommation énergétique d'une tour de 36 étages en jumeau numérique 3D.",
      },
      { property: "og:title", content: "Smart Energy Analytics — Jumeau numérique 3D" },
      {
        property: "og:description",
        content: "Surveillance temps réel et prédiction IA de la consommation énergétique d'une tour de 36 étages.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TwinApp,
});
