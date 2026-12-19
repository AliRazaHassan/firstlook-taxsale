"use client";

import { useEffect, useState } from "react";
import type { ScoredProperty } from "@/lib/engine";
import { PIPELINE_STAGES } from "../model";

/** The selected parcel's pipeline stage and next-action note, saved per parcel in the browser. */
export function usePipeline(selected: ScoredProperty | null) {
  const [pipelineStage, setPipelineStage] = useState<(typeof PIPELINE_STAGES)[number]>("Researching");
  const [pipelineNote, setPipelineNote] = useState("");

  useEffect(() => {
    if (!selected?.parcel_id) return;
    try {
      const raw = localStorage.getItem(`firstlook-pipeline-${selected.parcel_id}`);
      if (!raw) {
        setPipelineStage("Researching");
        setPipelineNote("");
        return;
      }
      const parsed = JSON.parse(raw) as { stage?: string; note?: string };
      setPipelineStage(PIPELINE_STAGES.includes(parsed.stage as (typeof PIPELINE_STAGES)[number]) ? parsed.stage as (typeof PIPELINE_STAGES)[number] : "Researching");
      setPipelineNote(typeof parsed.note === "string" ? parsed.note : "");
    } catch {
      setPipelineStage("Researching");
      setPipelineNote("");
    }
  }, [selected?.parcel_id]);

  function savePipeline(stage: (typeof PIPELINE_STAGES)[number], note: string) {
    setPipelineStage(stage);
    setPipelineNote(note);
    if (selected?.parcel_id) localStorage.setItem(`firstlook-pipeline-${selected.parcel_id}`, JSON.stringify({ stage, note }));
  }


  return { pipelineStage, pipelineNote, savePipeline };
}
