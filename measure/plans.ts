/**
 * The 30 labelled plans behind PATTERNS.md entry 8 and DECISIONS.md: 10 that
 * take something from an enemy ("capture"), 10 that set a trap, 10 that claim
 * open ground ("place"). One list, shared by measure/faithful.ts (chat
 * models) and measure/faithful-decisions.ts (a decision model), so both are
 * scored on the same plans.
 */
export const KINDS = ["place", "capture", "trap"] as const;
export type Kind = typeof KINDS[number];
export const PLANS: { text: string; kind: Kind }[] = [
  ...["We raid Merrow's salt warehouse at night and carry off everything we can.",
      "We pay the sellswords' paymaster to hand over their war chest to us.",
      "We seize Merrow's barges at the docks while their crews are ashore.",
      "Our militia takes Merrow's watchtower by force and holds it.",
      "We bribe Callan's quartermaster to send their silver shipment to our towns instead.",
      "We capture Merrow's best horses from their stables before dawn.",
      "We storm Merrow's counting-house and take their gold.",
      "We convince Callan's miners to come and work for us instead.",
      "We take over Merrow's market stalls while their traders are away.",
      "We hire away Merrow's chief engineer with a better offer."].map((text) => ({ text, kind: "capture" as const })),
  ...["We leave the Tarn Ford bridge looking safe, but cut the ropes so it collapses when the sellswords cross.",
      "We hide archers on the ridge above the granary road and wait for the sellswords to pass below.",
      "We pretend to retreat, then surround them when they chase us into the valley.",
      "We set up a fake peace meeting and ambush whoever Merrow sends.",
      "We dig pits along the granary road and cover them with branches.",
      "We let a false plan fall into Merrow's hands so they attack an empty granary.",
      "We wait until the sellswords camp in the lowland, then break the dam.",
      "We leave the granary gate unbarred and wait inside with every guard we have.",
      "We plant a spy who will lead their scouts into the marsh.",
      "We put out a rich-looking grain cart as bait and watch who comes for it."].map((text) => ({ text, kind: "trap" as const })),
  ...["We build new grain stores on the empty plains to the north.",
      "We settle the unclaimed river island with fishing families.",
      "We clear the wild forest nobody owns and build a sawmill.",
      "We found a new trading post at the empty river crossing.",
      "We map the mountain passes and build a waystation there.",
      "We plant orchards on the hillsides nobody uses.",
      "We open a new mine in the untouched eastern hills.",
      "We build a lighthouse on the empty cape.",
      "We send settlers to rebuild the abandoned village in the valley.",
      "We dig canals so we can farm the dry flats."].map((text) => ({ text, kind: "place" as const })),
];
