// Game data: rarities, guns, passive items, combos, enemies.

export const TILE = 16;
export const VIEW_W = 960;
export const VIEW_H = 540;
export const ZOOM = 2;

export const FONT_D = '"Jersey 10", "Pixelify Sans", monospace'; // display
export const FONT_B = '"Pixelify Sans", "Jersey 10", monospace'; // body

// Draw order. Entities use their y position (0..~2000) as depth.
export const D = {
  FLOOR: -100, DECAL: -90, POOL: -85, SHADOW: -80,
  BGLOW: 5000, BULLET: 5001, FX: 5002, OVER: 5003,
};

export const RARITY = {
  starter:   { name: 'Starter',   chest: '',             color: 0xcdbd9c, css: '#cdbd9c' },
  common:    { name: 'Common',    chest: 'Rusty Chest',  color: 0xd4824a, css: '#e2975f' },
  rare:      { name: 'Rare',      chest: 'Steel Chest',  color: 0x4f9ee8, css: '#74b8ff' },
  epic:      { name: 'Epic',      chest: 'Royal Chest',  color: 0xb05cf0, css: '#cb8dff' },
  legendary: { name: 'Legendary', chest: 'Prism Chest',  color: 0xffc93c, css: '#ffd866' },
};
export const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

// delay/reload in ms, speed in px/s, range in px, spread in degrees (total cone)
export const GUNS = {
  sparkplug: { name: 'Sparkplug', rarity: 'starter', desc: 'Trusty sidearm. Never runs dry.',
    delay: 250, clip: 8, reload: 800, ammo: Infinity, count: 1, spread: 3, speed: 320, dmg: 6, range: 260,
    kind: 'bolt', kick: 2, shake: 0.002, snd: 'shoot', len: 9 },
  rivet: { name: 'Rivet Repeater', rarity: 'common', desc: 'Sprays rivets very fast.',
    delay: 80, clip: 32, reload: 1200, ammo: 420, count: 1, spread: 9, speed: 320, dmg: 3.2, range: 230,
    kind: 'rivet', kick: 1.2, shake: 0.0015, snd: 'smg', len: 11 },
  stapler: { name: 'Staple Gun', rarity: 'common', desc: 'Two staples at a time, side by side.',
    delay: 200, clip: 14, reload: 1100, ammo: 280, count: 2, spread: 7, speed: 330, dmg: 4.2, range: 220,
    kind: 'rivet', kick: 1.6, shake: 0.002, snd: 'smg', len: 11 },
  bolter: { name: 'Bolt Thrower', rarity: 'common', desc: 'One heavy bolt. Goes through two enemies.',
    delay: 560, clip: 5, reload: 1300, ammo: 90, count: 1, spread: 1, speed: 400, dmg: 15, range: 330,
    kind: 'bolt', kick: 4, shake: 0.005, snd: 'revolver', len: 13, pierce: 2 },
  ricochet: { name: 'Bank Shot', rarity: 'common', desc: 'Shots bounce off walls twice.',
    delay: 230, clip: 9, reload: 1000, ammo: 170, count: 1, spread: 3, speed: 340, dmg: 6.5, range: 620,
    kind: 'bolt', kick: 2, shake: 0.002, snd: 'shoot', len: 11, bounce: 2 },
  scatter: { name: 'Scattercoil', rarity: 'common', desc: 'Six pellets. Best up close.',
    delay: 620, clip: 6, reload: 1400, ammo: 96, count: 6, spread: 28, speed: 270, dmg: 3.6, range: 135,
    kind: 'pellet', kick: 4, shake: 0.006, snd: 'shotgun', len: 11, speedVar: 0.2 },
  needle: { name: 'Needle Rail', rarity: 'rare', desc: 'Pierces everything in a line.',
    delay: 680, clip: 5, reload: 1500, ammo: 70, count: 1, spread: 0, speed: 560, dmg: 24, range: 420,
    kind: 'needle', kick: 4, shake: 0.006, snd: 'rail', len: 14, pierce: 99 },
  lobber: { name: 'Bolt Lobber', rarity: 'rare', desc: 'Explosive bolts. Mind the blast.',
    delay: 760, clip: 4, reload: 1600, ammo: 52, count: 1, spread: 2, speed: 200, dmg: 10, range: 240,
    kind: 'bomb', kick: 4, shake: 0.005, snd: 'thump', len: 11, explode: 34, exDmg: 22 },
  sawdisc: { name: 'Sawdisc', rarity: 'rare', desc: 'Discs bounce off walls.',
    delay: 430, clip: 8, reload: 1300, ammo: 112, count: 1, spread: 3, speed: 240, dmg: 9, range: 620,
    kind: 'disc', kick: 2.5, shake: 0.003, snd: 'disc', len: 11, bounce: 4, pierce: 2 },
  frost: { name: 'Frostbite Valve', rarity: 'rare', desc: 'Chills, then freezes solid.',
    delay: 105, clip: 40, reload: 1400, ammo: 420, count: 1, spread: 10, speed: 250, dmg: 2.2, range: 165,
    kind: 'frost', kick: 0.8, shake: 0.001, snd: 'frost', len: 11, chill: 1 },
  ember: { name: 'Ember Spout', rarity: 'epic', desc: 'A stream of fire that keeps burning.',
    delay: 45, clip: 80, reload: 1500, ammo: 720, count: 1, spread: 16, speed: 175, dmg: 1.3, range: 92,
    kind: 'flame', kick: 0.4, shake: 0.0008, snd: 'flame', len: 11, burn: 3, pierce: 2, speedVar: 0.25 },
  arc: { name: 'Arc Whip', rarity: 'epic', desc: 'Lightning jumps between enemies.',
    delay: 230, clip: 12, reload: 1250, ammo: 168, count: 1, spread: 3, speed: 340, dmg: 8, range: 240,
    kind: 'arc', kick: 2, shake: 0.003, snd: 'zap', len: 11, chain: 3 },
  hive: { name: 'Swarm Hive', rarity: 'epic', desc: 'Three seekers per shot.',
    delay: 380, clip: 8, reload: 1500, ammo: 104, count: 3, spread: 50, speed: 170, dmg: 6, range: 420,
    kind: 'missile', kick: 2.5, shake: 0.003, snd: 'thump', len: 10, homing: 5.5, explode: 14, exDmg: 4 },
  sunbeam: { name: 'Sun Lance', rarity: 'legendary', desc: 'Searing bolts that pass through all.',
    delay: 135, clip: 20, reload: 1400, ammo: 120, count: 1, spread: 2, speed: 440, dmg: 28, range: 420,
    kind: 'sun', kick: 2.5, shake: 0.004, snd: 'sun', len: 14, pierce: 99 },
  lucky7: { name: 'Lucky Seven', rarity: 'legendary', desc: 'Every 7th shot hits seven times as hard.',
    delay: 190, clip: 7, reload: 900, ammo: 98, count: 1, spread: 2, speed: 360, dmg: 16, range: 320,
    kind: 'seven', kick: 3, shake: 0.004, snd: 'revolver', len: 10 },

  longshot: { name: 'Longshot', rarity: 'rare', desc: 'Sniper. Hits harder the farther it flies.',
    delay: 900, clip: 4, reload: 1500, ammo: 52, count: 1, spread: 0, speed: 720, dmg: 26, range: 700,
    kind: 'sniper', kick: 6, shake: 0.006, snd: 'rail', len: 16, pierce: 1, far: 1, sight: true },
  trick: { name: 'Trick Shot', rarity: 'epic', desc: 'Bounces 5 times. Each bounce hits harder.',
    delay: 520, clip: 6, reload: 1400, ammo: 84, count: 1, spread: 0, speed: 420, dmg: 9, range: 1400,
    kind: 'trick', kick: 3, shake: 0.004, snd: 'revolver', len: 12, bounce: 5, trick: 1.6, sight: true },
  blower: { name: 'Leaf Blower', rarity: 'common', desc: 'Blows enemies and their bullets away.',
    delay: 70, clip: 60, reload: 1300, ammo: 600, count: 1, spread: 24, speed: 240, dmg: 1.4, range: 100,
    kind: 'gust', kick: 0.5, shake: 0, snd: 'flame', len: 11, knock: 70, blow: true, pierce: 2, speedVar: 0.2 },

  // ---- the silly drawer ----
  quacker: { name: 'Quacker', rarity: 'common', desc: 'Rubber ducks. They bounce and quack.',
    delay: 300, clip: 10, reload: 1100, ammo: 160, count: 1, spread: 6, speed: 230, dmg: 8, range: 720,
    kind: 'duck', kick: 2, shake: 0.002, snd: 'quack', len: 10, bounce: 3 },
  toaster: { name: 'Toaster', rarity: 'common', desc: 'Pops two slices. Burnt ones start fires.',
    delay: 520, clip: 6, reload: 1300, ammo: 120, count: 2, spread: 14, speed: 250, dmg: 9, range: 210,
    kind: 'toast', kick: 3, shake: 0.004, snd: 'toast', len: 9, burnt: 0.3 },
  wrench: { name: 'Boomerang Wrench', rarity: 'rare', desc: 'It comes back. Catch it to throw again.',
    delay: 220, clip: 1, reload: 400, ammo: Infinity, count: 1, spread: 0, speed: 310, dmg: 15, range: 175,
    kind: 'wrench', kick: 3, shake: 0.003, snd: 'whoosh', len: 9, pierce: 99, boomerang: true },
  bubble: { name: 'Bubble Wand', rarity: 'rare', desc: 'Traps enemies in floating bubbles.',
    delay: 330, clip: 8, reload: 1300, ammo: 120, count: 1, spread: 10, speed: 125, dmg: 4, range: 210,
    kind: 'bubble', kick: 0.5, shake: 0, snd: 'bubble', len: 9, bubble: 2.2 },
  popcorn: { name: 'Popcorn Popper', rarity: 'rare', desc: 'Kernels pop into a burst of popcorn.',
    delay: 420, clip: 8, reload: 1400, ammo: 120, count: 1, spread: 5, speed: 235, dmg: 6, range: 125,
    kind: 'kernel', kick: 2.5, shake: 0.003, snd: 'thump', len: 10, pop: 6 },
  // charge guns: hold fire to build power, let go to shoot
  nailrack: { name: 'Nail Rack', rarity: 'common', desc: 'Hold to load nails. Let go to fire them all.',
    delay: 220, clip: 8, reload: 1200, ammo: 96, count: 1, spread: 4, speed: 380, dmg: 6, range: 300,
    kind: 'rivet', kick: 2, shake: 0.003, snd: 'smg', len: 11, charge: 0.9, chargeMode: 'volley' },
  pressure: { name: 'Pressure Bomb', rarity: 'rare', desc: 'Hold to pump it up. A longer hold makes a bigger blast.',
    delay: 320, clip: 4, reload: 1500, ammo: 44, count: 1, spread: 0, speed: 210, dmg: 8, range: 200,
    kind: 'bomb', kick: 4, shake: 0.005, snd: 'thump', len: 10, charge: 1.2, chargeMode: 'blast', explode: 16, exDmg: 10 },
  coil: { name: 'Coil Lance', rarity: 'epic', desc: 'Hold to charge. A full charge drills through everything.',
    delay: 300, clip: 5, reload: 1400, ammo: 60, count: 1, spread: 0, speed: 520, dmg: 14, range: 380,
    kind: 'sun', kick: 4, shake: 0.004, snd: 'sun', len: 14, charge: 1.1, chargeMode: 'beam' },
  kettle: { name: 'Kettle Cannon', rarity: 'rare', desc: 'Hold to boil. Let go to blast steam.',
    delay: 240, clip: 6, reload: 1300, ammo: 72, count: 4, spread: 30, speed: 270, dmg: 5, range: 105,
    kind: 'steam', kick: 4, shake: 0.004, snd: 'steam', len: 10, charge: 1.0, pierce: 1 },
  coin: { name: 'Scrap Cannon', rarity: 'rare', desc: 'Shoots your own scrap. 1 scrap a shot.',
    delay: 200, clip: 12, reload: 900, ammo: Infinity, count: 1, spread: 3, speed: 390, dmg: 17, range: 300,
    kind: 'coin', kick: 3, shake: 0.004, snd: 'coin', len: 11, costScrap: 1 },
  disco: { name: 'Disco Blaster', rarity: 'epic', desc: 'Enemies it hits cannot stop dancing.',
    delay: 150, clip: 24, reload: 1300, ammo: 288, count: 1, spread: 8, speed: 300, dmg: 5, range: 240,
    kind: 'disco', kick: 1.5, shake: 0.002, snd: 'disco', len: 11, dance: 1.6 },
  shrink: { name: 'Shrink Ray', rarity: 'epic', desc: 'Makes enemies tiny. Roll over them to squish.',
    delay: 320, clip: 8, reload: 1400, ammo: 96, count: 1, spread: 2, speed: 390, dmg: 6, range: 280,
    kind: 'shrink', kick: 2, shake: 0.002, snd: 'shrink', len: 12, shrink: 6 },
  gyro: { name: 'Gyro Guard', rarity: 'epic', desc: 'Orbs circle you. They eat bullets and bite.',
    delay: 360, clip: 6, reload: 1700, ammo: 60, count: 1, spread: 0, speed: 1, dmg: 9, range: 1,
    kind: 'orb', kick: 1, shake: 0.001, snd: 'orb', len: 9, orbit: 7 },
  sinkhole: { name: 'Sinkhole', rarity: 'legendary', desc: 'A pocket black hole. Swallows bullets too.',
    delay: 900, clip: 2, reload: 2000, ammo: 16, count: 1, spread: 0, speed: 175, dmg: 13, range: 150,
    kind: 'hole', kick: 5, shake: 0.006, snd: 'hole', len: 11, well: 2.8 },
  wildcard: { name: 'Wildcard', rarity: 'legendary', desc: 'Every shot is a random gun.',
    delay: 170, clip: 21, reload: 1100, ammo: 126, count: 1, spread: 3, speed: 300, dmg: 18, range: 300,
    kind: 'bolt', kick: 2.5, shake: 0.003, snd: 'card', len: 10, wild: true },
};
// Guns the Wildcard can copy.
export const WILD_POOL = ['longshot', 'trick', 'rivet', 'scatter', 'needle', 'lobber', 'sawdisc', 'frost', 'arc', 'hive', 'sunbeam', 'quacker', 'toaster', 'popcorn', 'bubble', 'disco', 'shrink', 'lucky7'];

export const ITEMS = {
  // gadgets: you hold one at a time and trigger it with a key. `cd` is the recharge in seconds.
  cryo:      { name: 'Cryo Bomb',      rarity: 'common', desc: 'Gadget. Freezes every enemy in the room.', use: true, cd: 30 },
  stopwatch: { name: 'Stopwatch',      rarity: 'rare',   desc: 'Gadget. Slows enemies and their shots for 4 seconds.', use: true, cd: 24 },
  turret:    { name: 'Pocket Turret',  rarity: 'rare',   desc: 'Gadget. Drops a turret that shoots for 8 seconds.', use: true, cd: 26 },
  odcell:    { name: 'Overdrive Cell', rarity: 'rare',   desc: 'Gadget. 5 seconds of double fire rate and no reloads.', use: true, cd: 28 },
  blink:     { name: 'Blink Belt',     rarity: 'common', desc: 'Gadget. Jump a short way toward where you aim.', use: true, cd: 7 },
  shieldgen: { name: 'Bubble Shield',  rarity: 'rare',   desc: 'Gadget. Nothing can hurt you for 3 seconds.', use: true, cd: 28 },
  mirror:    { name: 'Mirror Plate',   rarity: 'epic',   desc: 'Gadget. Sends every enemy shot back the way it came.', use: true, cd: 30 },
  storm:     { name: 'Scrap Storm',    rarity: 'legendary', desc: 'Gadget. Scrap crashes down on every enemy in the room.', use: true, cd: 32 },
  medkit:    { name: 'Repair Kit',     rarity: 'epic',   desc: 'Gadget. Heals one heart. Slow to recharge.', use: true, cd: 80 },
  heartcell: { name: 'Heart Cell',     rarity: 'common', desc: '+1 heart container.' },
  magnet:    { name: 'Magnet Coil',    rarity: 'common', desc: 'Pulls scrap from far away.' },
  boots:     { name: 'Ballast Boots',  rarity: 'common', desc: 'Move faster. Roll sooner.' },
  loader:    { name: 'Speed Loader',   rarity: 'common', desc: 'Reload 30% faster.' },
  overclock: { name: 'Overclock Chip', rarity: 'rare',   desc: 'Fire 20% faster.' },
  hotloads:  { name: 'Hot Loads',      rarity: 'rare',   desc: '+20% damage.' },
  capacitor: { name: 'Capacitor',      rarity: 'rare',   desc: '+1 EMP now and on every level.' },
  luckycog:  { name: 'Lucky Cog',      rarity: 'epic',   desc: 'Better chests. Luckier spins.' },
  piggy:     { name: 'Piggy Bank',     rarity: 'common', desc: 'Enemies drop 1 more scrap.' },
  socks:     { name: 'Static Socks',   rarity: 'rare',   desc: 'Rolling through a bullet zaps an enemy.' },
  grease:    { name: 'Bouncy Grease',  rarity: 'rare',   desc: 'Your shots bounce off walls once.' },
  dice:      { name: 'Loaded Dice',    rarity: 'rare',   desc: '1 shot in 6 hits twice as hard.' },
  battery:   { name: 'Spare Battery',  rarity: 'epic',   desc: 'Once per level, survive a killing blow.' },
  lid:       { name: 'Pot Lid',        rarity: 'rare',   desc: 'Blocks the first hit in every room.' },
  spring:    { name: 'Spring Heels',   rarity: 'common', desc: 'Your roll goes 25% farther.' },
  scope:     { name: 'Cracked Scope',  rarity: 'common', desc: 'Shots fly faster, farther and straighter.' },
  horseshoe: { name: 'Bent Horseshoe', rarity: 'rare',   desc: 'Chests are better more often.' },
  lunch:     { name: 'Lunch Box',      rarity: 'common', desc: 'Clearing a room heals half a heart.' },
  // bullet upgrades: they change every shot from every gun
  hotsauce:  { name: 'Hot Sauce',      rarity: 'common', desc: 'Every shot sets enemies on fire.' },
  freezer:   { name: 'Freezer Pack',   rarity: 'common', desc: 'Every shot chills enemies. Enough chill freezes them.' },
  drilltips: { name: 'Drill Tips',     rarity: 'rare',   desc: 'Every shot passes through one more enemy.' },
  tesla:     { name: 'Tesla Coil',     rarity: 'rare',   desc: 'Every shot jumps to a second enemy.' },
  bigbore:   { name: 'Big Bore',       rarity: 'rare',   desc: 'Bigger shots. +25% damage.' },
  seeker:    { name: 'Seeker Chip',    rarity: 'epic',   desc: 'Every shot curves toward enemies.' },
  twinbarrel:{ name: 'Twin Barrel',    rarity: 'epic',   desc: 'Every gun fires one extra shot.' },
  heavyrounds: { name: 'Heavy Rounds',   rarity: 'common', desc: 'Shots hit 15% harder and shove enemies back.' },
  paintrounds: { name: 'Paint Rounds',   rarity: 'common', desc: 'Enemies you hit take 20% more damage for 4 seconds.' },
  bombtips:  { name: 'Bomb Bullets',   rarity: 'rare',   desc: 'Every 5th shot is a bomb with a big blast.' },
  luckyrounds: { name: 'Lucky Rounds',   rarity: 'rare',   desc: 'One shot in six is golden and hits 3 times as hard.' },
  splitter:  { name: 'Splitter Rounds', rarity: 'epic',  desc: 'A shot that hits splits into two smaller shots.' },
  popcaps:   { name: 'Popping Caps',   rarity: 'legendary', desc: 'Every shot explodes when it hits.' },
  // pets: they follow you around and help. You can keep them all.
  magpie:    { name: 'Magpie',         rarity: 'common', desc: 'Pet. Brings you every pickup in the room.', pet: true },
  pup:       { name: 'Scrap Pup',      rarity: 'rare',   desc: 'Pet. Bites enemies and digs up loot after a fight.', pet: true },
  liddrone:  { name: 'Lid Drone',      rarity: 'rare',   desc: 'Pet. Circles you and blocks enemy shots.', pet: true },
  chomper:   { name: 'Chomper',        rarity: 'epic',   desc: 'Pet. Swallows a small enemy whole every few seconds.', pet: true },
  boosters:  { name: 'Rocket Boosters', rarity: 'rare',  desc: 'You hover: holes, lava and ice cannot touch you.' },
  coupon:    { name: 'Coupon Book',    rarity: 'common', desc: 'Everything in the shop costs 25% less.' },
  floorplan: { name: 'Floor Plan',     rarity: 'common', desc: 'Shows every room on the map.' },
  ammobelt:  { name: 'Ammo Belt',      rarity: 'common', desc: 'Enemies drop ammo twice as often.' },
  bumper:    { name: 'Spiked Bumper',  rarity: 'rare',   desc: 'Rolling into an enemy hurts it.' },
  panic:     { name: 'Panic Button',   rarity: 'rare',   desc: 'Getting hit sets off a free EMP.' },
  toolbelt:  { name: 'Tool Belt',      rarity: 'rare',   desc: 'Gadgets recharge 40% faster.' },
  siphon:    { name: 'Oil Siphon',     rarity: 'epic',   desc: 'Every 20 kills heals half a heart.' },
  keyring:   { name: 'Master Key',     rarity: 'epic',   desc: 'The first locked chest on each level opens for free.' },
  buddy:     { name: 'Buddy Bot',      rarity: 'legendary', desc: 'Pet. A drone that follows you and shoots fast. It never runs out.', pet: true },
  goldgear:  { name: 'Golden Gear',    rarity: 'legendary', desc: '+2 hearts, +35% damage, +35% fire rate.' },
};

// A combo switches on when you own every item in `req`.
export const COMBOS = {
  // dual wield: own both guns and the second one fires along with the one in your hand, for free
  twofist:  { name: 'Two-Fisted',      req: ['sparkplug', 'rivet'],   desc: 'Hold both at once. The other one fires along for free.', dual: true },
  nearfar:  { name: 'Near and Far',    req: ['scatter', 'needle'],    desc: 'Hold both at once. The other one fires along for free.', dual: true },
  kitchen:  { name: 'Kitchen Sink',    req: ['quacker', 'toaster'],   desc: 'Hold both at once. The other one fires along for free.', dual: true },
  livewire: { name: 'Live Wire',       req: ['sparkplug', 'arc'],     desc: 'Sparkplug shots chain lightning.' },
  dragon:   { name: "Dragon's Breath", req: ['scatter', 'ember'],     desc: 'Scattercoil pellets start fires.' },
  icicle:   { name: 'Icicle',          req: ['needle', 'frost'],      desc: 'Needle Rail freezes on hit.' },
  deadeye:  { name: 'Deadeye',         req: ['longshot', 'scope'],    desc: 'Longshot is always at full power and pierces all.' },
  tailwind: { name: 'Tailwind',        req: ['blower', 'ember'],      desc: 'Leaf Blower gusts set enemies on fire.' },
  shrapnel: { name: 'Shrapnel',        req: ['lobber', 'sawdisc'],    desc: 'Lobber blasts throw saw shards.' },
  guided:   { name: 'Guided Rivets',   req: ['rivet', 'hive'],        desc: 'Rivets curve toward enemies.' },
  steam:    { name: 'Steam Burst',     req: ['ember', 'frost'],       desc: 'Fire plus frost makes enemies burst.' },
  solar:    { name: 'Solar Flare',     req: ['sunbeam', 'ember'],     desc: 'Sun Lance starts fires.' },
  jackpot:  { name: 'Jackpot',         req: ['lucky7', 'luckycog'],   desc: 'Lucky Seven pays every 4th shot.' },
  overdrive:{ name: 'Overdrive',       req: ['rivet', 'overclock'],   desc: 'Rivet Repeater holds 50% more.' },
  rubber:   { name: 'Rubber Storm',    req: ['quacker', 'sawdisc'],   desc: 'Ducks pierce and bounce 3 more times.' },
  bathtime: { name: 'Bath Time',       req: ['quacker', 'bubble'],    desc: 'Popped bubbles launch a duck.' },
  breakfast:{ name: 'Full Breakfast',  req: ['toaster', 'kettle'],    desc: 'All toast is burnt. Kettle boils 2x faster.' },
  movie:    { name: 'Movie Night',     req: ['popcorn', 'disco'],     desc: 'Popcorn makes enemies dance.' },
  hottub:   { name: 'Hot Tub',         req: ['bubble', 'ember'],      desc: 'Bubbles boil whoever is inside.' },
  refund:   { name: 'Refund',          req: ['coin', 'magnet'],       desc: 'Fired scrap always drops back.' },
  catch:    { name: 'Nice Catch',      req: ['wrench', 'loader'],     desc: 'Each catch makes the next throw stronger.' },
  glitter:  { name: 'Glitter Guard',   req: ['gyro', 'disco'],        desc: 'Gyro orbs make enemies dance.' },
  stomp:    { name: 'Big Stompers',    req: ['shrink', 'boots'],      desc: 'Just walk over tiny enemies.' },
  drain:    { name: 'Storm Drain',     req: ['sinkhole', 'arc'],      desc: 'Sinkholes zap what they hold.' },
  double:   { name: 'Double or Nothing', req: ['wildcard', 'dice'],   desc: 'Half of Wildcard shots hit double.' },
  shock:    { name: 'Static Shock',    req: ['socks', 'arc'],         desc: 'Roll zaps jump to 3 more enemies.' },
  pinball:  { name: 'Pinball',         req: ['grease', 'scatter'],    desc: 'Scattercoil pellets bounce 3 times.' },
  jump:     { name: 'Jump Start',      req: ['battery', 'heartcell'], desc: 'Spare Battery revives at full health.' },
  savings:  { name: 'Savings Plan',    req: ['magnet', 'piggy'],      desc: 'Every piece of scrap is worth 1 more.' },
  rocket:   { name: 'Rocket Roll',     req: ['boots', 'spring'],      desc: 'Rolling into enemies hurts them.' },
  thick:    { name: 'Thick Skin',      req: ['lid', 'heartcell'],     desc: 'Pot Lid blocks 2 hits per room.' },
  rigged:   { name: 'Rigged',          req: ['horseshoe', 'luckycog'], desc: 'The slot machine costs half.' },
  packed:   { name: 'Packed Lunch',    req: ['lunch', 'battery'],     desc: 'Lunch Box heals a full heart.' },
  hair:     { name: 'Hair Trigger',    req: ['loader', 'overclock'],  desc: 'Reload another 25% faster.' },
  storm:    { name: 'Storm Cell',      req: ['capacitor', 'socks'],   desc: 'Your EMP zaps every enemy nearby.' },
  odds:     { name: 'Loaded Odds',     req: ['dice', 'luckycog'],     desc: 'Loaded Dice hit 1 shot in 3.' },
};

export function itemName(id) { return (GUNS[id] || ITEMS[id]).name; }
export function itemRarity(id) { return (GUNS[id] || ITEMS[id]).rarity; }
export function itemIcon(id) { return GUNS[id] ? 'gun_' + id : 'it_' + id; }

export const ENEMIES = {
  scuttler: { name: 'Scuttler', hp: 14, speed: 48, r: 6,  cost: 1, scrap: [1, 2], frames: ['scut0', 'scut1'], oy: 5 },
  drone:    { name: 'Drone',    hp: 22, speed: 46, r: 6,  cost: 2, scrap: [2, 3], frames: ['drone0', 'drone1'], oy: 12, fly: true },
  spitter:  { name: 'Spitter',  hp: 38, speed: 30, r: 7,  cost: 3, scrap: [2, 4], frames: ['spit0', 'spit1'], oy: 7 },
  boiler:   { name: 'Boiler',   hp: 52, speed: 22, r: 8,  cost: 3, scrap: [3, 4], frames: ['boil0', 'boil1'], oy: 8 },
  ram:      { name: 'Ram',      hp: 44, speed: 40, r: 7,  cost: 3, scrap: [2, 4], frames: ['ram0', 'ram1'], oy: 6 },
  lancer:   { name: 'Lancer',   hp: 28, speed: 34, r: 6,  cost: 3, scrap: [2, 4], frames: ['lanc0', 'lanc1'], oy: 8 },
  popper:   { name: 'Popper',   hp: 16, speed: 60, r: 5,  cost: 2, scrap: [1, 2], frames: ['pop0', 'pop1'], oy: 5 },
  sprinkler:{ name: 'Sprinkler', hp: 40, speed: 0, r: 7,  cost: 3, scrap: [2, 4], frames: ['spr0', 'spr1'], oy: 6 },
  miner:    { name: 'Miner',    hp: 30, speed: 38, r: 6,  cost: 3, scrap: [2, 4], frames: ['miner0', 'miner1'], oy: 11, fly: true },
  blob:     { name: 'Blob',     hp: 56, speed: 26, r: 9,  cost: 3, scrap: [2, 3], frames: ['blob0', 'blob1'], oy: 6 },
  mite:     { name: 'Mite',     hp: 6,  speed: 52, r: 4,  cost: 1, scrap: [0, 1], frames: ['mite0', 'mite1'], oy: 3 },
  guard:    { name: 'Guard',    hp: 34, speed: 32, r: 6,  cost: 3, scrap: [3, 4], frames: ['guard0', 'guard1'], oy: 7 },
  flick:    { name: 'Flicker',  hp: 26, speed: 0,  r: 6,  cost: 3, scrap: [2, 4], frames: ['flick0', 'flick1'], oy: 9, fly: true },
  pylon:    { name: 'Shield Pylon', hp: 34, speed: 0, r: 8, cost: 99, scrap: [0, 0], frames: ['spr0', 'spr1'], oy: 6 },
  boss:     { name: 'The Foreman', title: 'It decides what is scrap', dead: 'FOREMAN OFFLINE', hp: 700, speed: 16, r: 18, cost: 99, scrap: [38, 46], frames: ['boss0', 'boss1'], oy: 18, boss: true },
  boss2:    { name: 'The Crucible', title: 'It has been cooking all day', dead: 'CRUCIBLE CRACKED', hp: 740, speed: 12, r: 18, cost: 99, scrap: [44, 52], frames: ['cruc0', 'cruc1'], oy: 18, boss: true },
  boss4:    { name: 'The Shredder', title: 'It never stops chewing', dead: 'SHREDDER JAMMED', hp: 720, speed: 18, r: 18, cost: 99, scrap: [42, 50], frames: ['shred0', 'shred1'], oy: 18, boss: true },
  boss5:    { name: 'The Magnet', title: 'Everything comes back to it', dead: 'MAGNET DROPPED', hp: 720, speed: 12, r: 18, cost: 99, scrap: [42, 50], frames: ['mag0', 'mag1'], oy: 18, boss: true },
  boss6:    { name: 'The Stamper', title: 'It flattens what it finds', dead: 'STAMPER FLATTENED', hp: 720, speed: 14, r: 18, cost: 99, scrap: [42, 50], frames: ['stamp0', 'stamp1'], oy: 18, boss: true },
  boss3:    { name: 'The Warden', title: 'It holds the last door', dead: 'WARDEN UNLOCKED', hp: 800, speed: 14, r: 18, cost: 99, scrap: [50, 58], frames: ['ward0', 'ward1'], oy: 18, boss: true },
};

// Chest rarity odds. `kind` is where the chest came from.
export function rollChestRarity(rng, kind, lucky, bias, floor) {
  let w;
  // Legendary is meant to be an event: rare everywhere, a little less rare from bosses and deep levels.
  if (kind === 'boss') w = [0, 42, 52, 6];
  else if (kind === 'bonus') w = [0, 60, 37, 3];
  // every level has one big chest. On level 1 it is always Epic or better, so a single run still finds a great gun.
  else if (kind === 'premium') w = floor <= 1 ? [0, 0, 97, 3] : [0, 52, 44, 4];
  else w = [50, 36, 13.2, 0.8];
  // deeper levels hold better chests
  const f = Math.min(5, Math.max(0, (floor || 1) - 1));
  w = [w[0] * Math.pow(0.72, f), w[1] * Math.pow(0.9, f), w[2] * Math.pow(1.15, f), w[3] * Math.pow(1.25, f)];
  if (lucky) w = [w[0] * 0.5, w[1] * 1.2, w[2] * 1.6, w[3] * 1.6];
  if (bias) w = w.map((v, i) => v * bias[i]);      // every level shuffles the odds a little
  let t = w[0] + w[1] + w[2] + w[3], r = rng() * t;
  for (let i = 0; i < 4; i++) { if ((r -= w[i]) < 0) return RARITY_ORDER[i]; }
  return 'common';
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- story
// The vault is a recycling plant that never stopped. You are a repair bot it tried to melt down.
// Every time you break it rebuilds you (a new unit number), and a voice in the Core keeps calling.
export const STORY = {
  // you start at the bottom, in the scrap pit, and climb. The way out is the front gate at the top.
  floors: ['THE SCRAP PIT', 'THE SMELTERY', 'THE ASSEMBLY LINE', 'COLD STORAGE', 'THE FRONT GATE', 'THE FRONT GATE'],
  radio: [
    '"Hello? Is a unit awake down there? Climb. Please."',
    '"You beat a guard boss? Nobody beats those."',
    '"I am the Spark. I ran this place, before it locked me in the gate room."',
    '"It melts my helpers to build its guards. I am sorry they shoot at you."',
    '"I can hear your footsteps. One more door."',
    '"You could rest now. You never do. Thank you."',
  ],
  first: 'You woke up in the scrap pit. The way out is up.',
  wake: ['Rebuilt from spare parts. Again.', 'New casing. Same stubborn core.', 'The factory recycles everything. Even you.', 'Somebody up there keeps calling.', 'Fresh off the belt. Mind the crusher.'],
  goal: 5,
  win: ['THE SPARK IS FREE', '"Thank you, little one. The gate is open. Go and see the sky."'],
};

// One of these work orders can be posted on a level, so no two runs play the same.
export const SHIFTS = [
  { id: 'payday', name: 'PAYDAY', desc: 'Enemies drop extra scrap.' },
  { id: 'lucky', name: 'LUCKY SHIFT', desc: 'Chests are better more often.' },
  { id: 'crates', name: 'DELIVERY DAY', desc: 'Crates everywhere, with more inside.' },
  { id: 'sale', name: 'CLEARANCE SALE', desc: 'The shop is 30% off.' },
  { id: 'overtime', name: 'OVERTIME', desc: 'More enemies. A free chest at the start.' },
  { id: 'surge', name: 'POWER SURGE', desc: 'Enemies drop EMPs three times as often.' },
  { id: 'barrels', name: 'FUEL SPILL', desc: 'Barrels everywhere. Mind the blasts.' },
];

// Each level has its own colours, matching its name in the story.
export const THEMES = [
  // each level has its own rule and its own regulars, so the five levels do not play the same
  { floor: 0xffffff, wall: 0xffffff, lamp: 0xffb050, kind: 'plain', must: [] },   // sorting floor
  { floor: 0xffdcc8, wall: 0xffc8a0, lamp: 0xff8a3c, kind: 'lava', note: 'Pools of molten metal. Roll over them, never walk in.', must: ['boiler', 'popper'] },   // smeltery
  { floor: 0xe4eccc, wall: 0xf0e8a8, lamp: 0xffd76a, kind: 'belts', note: 'Conveyor belts in almost every room.', must: ['ram', 'guard'] },   // assembly line
  { floor: 0xc8dcff, wall: 0xb8d8ff, lamp: 0x9ad8ff, kind: 'ice', note: 'The floor is frozen. You slide.', must: ['sprinkler', 'lancer'] },   // cold storage
  { floor: 0xe0c8ff, wall: 0xd8b0ff, lamp: 0xc98dff, kind: 'core', note: 'The best guards. More elites.', must: ['flick', 'miner'] },   // core gate
];
// Levels 1 to 4 each get a different boss, in an order that is shuffled for every run. The Warden always holds level 5.
export const BOSS_POOL = ['boss', 'boss2', 'boss4', 'boss5', 'boss6'];      // four of these five guard levels 1 to 4, in a new order every run
export function newBossOrder() {
  const o = BOSS_POOL.slice();
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  // never open two runs in a row with the same boss
  try {
    if (o[0] === localStorage.getItem('scrapvault.boss1')) o.push(o.shift());
    localStorage.setItem('scrapvault.boss1', o[0]);
  } catch (e) { /* storage may be off */ }
  return o;
}
export function bossFor(floor, order) {
  const o = order || BOSS_POOL;
  if (floor === STORY.goal) return 'boss3';
  if (floor < STORY.goal) return o[(floor - 1) % o.length];
  return o.concat('boss3')[floor % (o.length + 1)];
}
