// What is printed on the worksheet before a department makes it its own. The
// starting values match the Davis County, Utah, Field Operations Guide (2022):
// notices every 5 minutes, a PAR every 20 minutes, a PAR at each benchmark, and
// the ERUPT-T-T list for a MAYDAY.

// A department that adds its name gets it in the title.
export const worksheetTitle = (department) => `${department || "Fire"} Incident Tactical Worksheet`;

export const MINUTE = 60 * 1000;

export const DEFAULT_SETTINGS = {
  // The department's own name for the title of the worksheet and of its logs.
  department: "",
  // Minutes between the marks on the elapsed time strip. 0 turns them off.
  elapsedEvery: 5,
  // Minutes between PARs. 0 turns the clock reminder off; benchmarks and a
  // MAYDAY still ask for one.
  parEvery: 20,
  // Minutes on a crew's timer before the app sounds an alert. No department
  // rule was found for this number, so every department has to set its own.
  crewAlert: 20,
  sound: true,
};

// The minutes offered as buttons. Any other whole number can be typed.
export const SETTING_CHOICES = {
  elapsedEvery: [0, 5, 10],
  parEvery: [0, 10, 15, 20, 30],
  crewAlert: [0, 10, 12, 15, 18, 20, 25, 30],
};

// How long before a crew's alert its card turns amber. An alert set shorter than
// twice this turns amber halfway.
export const CREW_WARN_BEFORE = 5 * MINUTE;
// An alert that was acknowledged comes back after this long if the crew's timer
// is still running.
export const CREW_ALERT_REPEAT = 5 * MINUTE;

// A PAR that was started and never finished asks for attention after this long.
export const PAR_LATE = 5 * MINUTE;

export const DEFAULT_TASKS = [
  ["fire-attack", "Fire Attack"],
  ["backup-lines", "Support/Backup Lines"],
  ["fdc", "FDC Connection"],
  ["standpipe", "Standpipe Connection"],
  ["exposure", "Exposure"],
  ["search", "Search/Rescue"],
  ["evacuation", "Evacuation"],
  ["ventilation", "Ventilation"],
  ["water-supply", "Water Supply"],
  ["second-water", "Secondary Water Supply"],
  ["irit", "IRIT"],
  ["rit", "RIT"],
  ["safety", "Assign Safety Officer"],
  ["accountability", "Assign Accountability Officer"],
  ["utilities", "Utilities"],
  ["gas", "Gas"],
  ["electric", "Electric"],
  ["water", "Water"],
  ["rehab", "Rehab"],
  ["salvage", "Salvage"],
  ["overhaul", "Overhaul"],
  ["medical", "Medical"],
  ["traffic", "Traffic Control", "outside"],
  ["police", "Police", "outside"],
  ["pio", "PIO", "outside"],
  ["investigators", "Investigators", "outside"],
  ["fire-marshal", "Fire Marshal", "outside"],
  ["state-fire-marshal", "State Fire Marshal", "outside"],
  ["health", "Health Department", "outside"],
  ["occupant", "Occupant Services", "outside"],
  ["board-up", "Board Up", "outside"],
  ["red-cross", "Red Cross", "outside"],
].map(([id, name, group = "fire"]) => ({ id, name, group }));

export const CARD_COUNT = 12;

export const PLACES = [
  "Side A",
  "Side B",
  "Side C",
  "Side D",
  "Floor 1",
  "Floor 2",
  "Floor 3",
  "Basement",
  "Attic",
  "Roof",
  "Outside",
];

export const ALARMS = ["1st alarm", "2nd alarm", "3rd alarm"];

// Each line of the Initial Size-Up. `choices` are picked one at a time and
// `fields` are typed. Filling in either one ticks the line.
export const SIZE_UP = [
  { key: "workingFire", label: "Working Fire Notifications", choices: ALARMS },
  {
    key: "onScene",
    label: "On Scene Report",
    fields: [
      ["location", "Location"],
      ["building", "Building Type"],
      ["conditions", "Smoke and Fire Conditions"],
      ["exposures", "Threats to Exposures"],
    ],
  },
  { key: "strategy", label: "Declare Strategy", choices: ["Offensive", "Defensive"] },
  {
    key: "mode",
    label: "Declare Mode",
    choices: ["Investigative", "Fast Action", "Command"],
  },
  {
    key: "command",
    label: "Establish Command",
    fields: [
      ["commandName", "Name"],
      ["commander", "Incident Command"],
      ["sideA", 'Designated "A" Side'],
      ["commandPost", "Command Post Location"],
    ],
  },
  {
    key: "accountability",
    label: "Designate Accountability Location",
    fields: [
      ["accountabilityAt", "Accountability Location"],
      ["initialOperation", "Initial Operation"],
      ["urgentNeeds", "Urgent Needs"],
      ["incoming", "Instruction to Incoming Units"],
    ],
  },
];

export const SIZE_UP_FIELDS = Object.fromEntries(
  SIZE_UP.flatMap((line) => line.fields || [])
);

export const BENCHMARKS = [
  { key: "allClear", label: '"All Clear" Complete' },
  { key: "underControl", label: "Fire Under Control" },
  { key: "lossStopped", label: "Loss Stopped" },
];

// The checklist a department starts with. It can have its own (see store.js), and
// each MAYDAY keeps the list it was called with. "time" ticks itself.
export const MAYDAY_STEPS = [
  { key: "emergencyTraffic", label: "Emergency Traffic Declared" },
  { key: "rit", label: "RIT Deployed" },
  { key: "upgrade", label: "Upgrade the assignment" },
  { key: "par", label: "PAR on ALL crews in the hazard zone" },
  { key: "channel", label: "Tactical Channel assigned for the specific fire" },
  { key: "tools", label: "Tools needed" },
  { key: "time", label: "Time the MAYDAY was called" },
];

export const MAYDAY_FIELDS = [
  ["who", "Who"],
  ["where", "Where"],
  ["problem", "Problem"],
  ["air", "Air"],
];

export const ORDERS = [
  { key: "withdraw", label: "Withdraw", detail: "Crews come out and bring their hoses" },
  { key: "abandon", label: "Abandon", detail: "Crews come out now and leave their hoses" },
];

export const UNIT_STATUS = {
  enroute: "Enroute",
  ready: "Ready For Assignment",
  assigned: "Assigned",
  rehab: "Rehab",
  released: "Released",
};
