// One snapshot reading that follows the style file, shared by the sky-reading
// tests so the Node server and the Worker are checked against the same text.
// Placements: Sun Pisces, Moon Libra, Rising Capricorn.

const GOOD = [
  "**Core Message**",
  "People meet a composed, serious person first, and that is not the whole story. You absorb the atmosphere around you and settle when things are calm between people. The composure keeps that from showing. (Capricorn Rising, Pisces Sun, Libra Moon)",
  "",
  "**The Pattern**",
  "You enter rooms assessing before you commit, and people take you seriously right away. The cost is that you get handed responsibility without being asked what you want. (Capricorn Rising)",
  "",
  "Underneath, you pick up what goes unsaid and make meaning from it. Boundaries blur, so you carry what is not yours and avoid what is. (Pisces Sun)",
  "",
  "You settle when relationships are calm. You soften an objection until it no longer sounds like one. (Moon in Libra)",
  "",
  "**Where It Pulls**",
  "Your Libra Moon wants things pleasant. Your Capricorn Rising wants the room to stay orderly. One side keeps the peace. The other keeps the distance. (Moon in Libra, Capricorn Rising)",
  "",
  "**Where It Works**",
  "You make hard conversations easier to enter. (Moon in Libra) You bring imagination and compassion, and people feel accepted around you. (Pisces Sun) You can carry responsibility without needing applause. (Capricorn Rising)",
  "",
  "**Your Choice Point**",
  "Is this mine to carry, or am I choosing the agreement because it gets me out of the conversation?",
  "",
  "**Try This**",
  "State one preference today before you explain why the other option is also reasonable.",
  "",
  "**Check-in**",
  "Where did I keep things pleasant today, and what did it cost?",
  "",
  "Placements describe tendencies. They are not predictions or diagnoses."
].join("\n");

// a reading for the same chart with no birth time: only Sun and Moon are factors
const NO_TIME = [
  "**Core Message**",
  "You absorb the atmosphere around you and settle when things are calm between people. Underneath, you pick up what goes unsaid and make meaning from it. The pull is between keeping the peace and knowing what you actually want. (Pisces Sun, Libra Moon)",
  "",
  "**The Pattern**",
  "You read the room before anyone speaks, and you carry what is not yours. Boundaries blur, so the mood of a place can decide your day. (Pisces Sun)",
  "",
  "You settle when relationships are calm. You soften an objection until it no longer sounds like one, and the agreement arrives before you have decided whether you wanted it. (Moon in Libra)",
  "",
  "You notice what people need and you often meet it first. That is a real skill, and it costs you time you would have spent on your own direction. (Pisces Sun)",
  "",
  "**Where It Pulls**",
  "Your Pisces Sun wants to merge with what is around it. Your Libra Moon wants the room to stay pleasant. Both sides avoid a clear no, which leaves you managing a mood instead of naming a need. (Pisces Sun, Moon in Libra)",
  "",
  "**Where It Works**",
  "You make hard conversations easier to enter. (Moon in Libra) You bring imagination and compassion, and people feel accepted around you. (Pisces Sun)",
  "",
  "**Your Choice Point**",
  "Is this mine to carry, or am I choosing the agreement because it gets me out of the conversation?",
  "",
  "**Try This**",
  "State one preference today before you explain why the other option is also reasonable.",
  "",
  "**Check-in**",
  "Where did I keep things pleasant today, and what did it cost?",
  "",
  "Placements describe tendencies. They are not predictions or diagnoses."
].join("\n");

module.exports = { GOOD, NO_TIME };
