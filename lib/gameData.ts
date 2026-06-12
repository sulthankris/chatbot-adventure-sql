export const DEFAULT_SCENARIOS = [
  "You wake up in a cold, damp dungeon cell. The door is slightly ajar, and you hear the distant snoring of a goblin guard.",
  "You stand at the edge of a neon-lit precipice in Sector 7. Your cybernetic arm sparks. You have one hour to find the data chip.",
  "The tavern is rowdy and loud. A cloaked figure approaches your table and slides a sealed envelope across the wood.",
  "You are lost in the Whispering Woods. The trees seem to be moving when you aren't looking, and night is falling fast.",
  'Foggy coastal town at dusk, wooden pier stretching into dark waters, seagulls circling above rusted fishing boats, orange streaks in overcast sky, weathered sign reading "Pelabuhan Karangjati", cinematic lighting, 4k resolution, no visible people',
  "You are the captain of the Starship Aegis. The red alert siren is blaring. 'Captain! Unknown vessel approaching!' yells your pilot."
];

export const getRandomScenario = () => {
  const randomIndex = Math.floor(Math.random() * DEFAULT_SCENARIOS.length);
  return DEFAULT_SCENARIOS[randomIndex];
};