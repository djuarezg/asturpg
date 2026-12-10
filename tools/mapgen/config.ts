// Playable area: Cimavilla, Centro, San Lorenzo, Poniente and El Natahoyo.
// [south, west, north, east] in degrees.
export const BBOX: [number, number, number, number] = [43.528, -5.682, 43.5505, -5.636];

// Metres per tile. The game is stylised: characters and doors are oversized, so the
// city is compressed a little (4 m per 32 px tile) to keep streets and blocks readable.
export const METRES_PER_TILE = 4;
