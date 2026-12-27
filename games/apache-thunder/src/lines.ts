// Everything the co-pilot says. He is from the South: slow talker, dry, never rattled. Rules: short, and never funnier than it is
// clear. In danger the order comes first and the remark second, if at all. The drawl stays light enough to read in a fight.
// {words} in braces are filled in. A line is not used twice until its whole set has been.

/** Callsigns, with how he introduces himself. Another one flies with you in every campaign. */
export const CREW: Record<string, string> = {
  Cornbread: 'Name\u2019s Cornbread. Baked some once on an engine block. Folks still bring it up.',
  Molasses: 'They call me Molasses. I talk slow. You best not fly that way.',
  Copperhead: 'Copperhead. Had red hair once, and a sunny disposition. Lost \u2019em both.',
  Rattler: 'Name\u2019s Rattler. Sat on one in flight school. He got over it. I ain\u2019t.',
  Preacher: 'Preacher\u2019s the name. I do weddings, funerals and missile warnings.',
  Deacon: 'Deacon, ridin\u2019 with you today. I done prayed for the both of us, so mind the paint.',
  Biscuit: 'I\u2019m Biscuit. Flaky on the outside, and I don\u2019t travel well.',
  Smokey: 'Call me Smokey. It was one little forest fire, and it was years ago.',
  Hoss: 'Name\u2019s Hoss. If she flies a little low on my side, we don\u2019t discuss it.',
  Muskrat: 'Muskrat. On account of the mustache. The mustache is gone. The name ain\u2019t.',
  Bushwacker: 'Bushwacker. I landed a mite short once. Them trees had it comin\u2019.',
  Tumbleweed: 'They call me Tumbleweed. I fainted at one parade. One.',
};
export const LINES = {
  // ---------- danger ----------
  spotted: [
    'They see us. Git a hill between us and them.',
    'They done spotted us. In their defense, we\u2019re a helicopter.',
    'Well, they\u2019re madder than a wet hen. Git behind somethin\u2019.',
    'They seen us. Hills are free, hoss. Use one.',
    'Kicked the hornet nest, didn\u2019t we. Find us a hill.',
  ],
  missile: [
    'Missile! Git behind a hill!',
    'Missile! Any hill\u2019ll do!',
    'Missile! Turn like your britches is on fire!',
    'Missile! Hill! Now\u2019d be real nice!',
    'Missile! Run like a scalded dog!',
    'Lord, another missile! Hide us!',
  ],
  salvo: ['Two missiles! Turn hard, or git the boat between us!', 'Two more! Turn, turn, sweet baby Moses, turn!', 'Two missiles! I counted twice! Turn hard!'],
  hunter: [
    'Hunter helicopter comin\u2019 from the {way}. Hide, outrun him or fight him.',
    'Hunter helicopter, {way}. He\u2019s meaner than a sack of rattlesnakes.',
    'Hunter helicopter from the {way}. And I was just fixin\u2019 to eat.',
    'Another hunter helicopter, {way}. They breed like rabbits.',
  ],
  hurt: [
    'We got more holes than a screen door. Take us home.',
    'I can see the ground through the floor. That ain\u2019t regulation. Home, please.',
    'She\u2019s held together with spit and balin\u2019 wire. Take us home.',
  ],
  saved: ['That should\u2019ve killed us. Plates held. They won\u2019t twice.', 'Well, slap my knee and call the insurance. That armor\u2019s done, now.'],
  lowFuel: ['Quarter tank left. Start thinkin\u2019 about home.', 'We\u2019re down to a quarter tank. It\u2019s a long walk in these boots.', 'Quarter tank. She\u2019s thirstier than a camel at a fish fry.'],
  lastFuel: ['Forty-five seconds of fuel. I\u2019d like to land with some of it.', 'Forty-five seconds of fuel. After that she flies like a piano.'],
  dry: ['Tanks are dry! Set her down on the pad, now!', 'Hear that? Me neither! Engine\u2019s quit! Pad, now!'],
  civilian: [
    'That was a civilian! Mind what you\u2019re shootin\u2019 at.',
    'That was some poor fella\u2019s car! My mama would tan your hide.',
    'Civilian! They\u2019re the ones not shootin\u2019. It\u2019s a real good clue.',
  ],
  flares: ['Flares! He shook that one off. Hit him again!', 'Slicker than a greased hog, ain\u2019t he? Hit him again!'],
  // ---------- the enemy ----------
  radar: ['Radar\u2019s down. Their missiles just went half blind.', 'Radar\u2019s down. Now they couldn\u2019t find their own behind with both hands.', 'No more radar. They\u2019re blinder than a mole in a coal sack.'],
  spareRadar: ['Radar\u2019s down. Wasn\u2019t nobody usin\u2019 it, but still.'],
  fuelOut: ['That was all their fuel. Give it two minutes and watch the roads.', 'There goes the depot. Two minutes from now they\u2019re all walkin\u2019, bless their hearts.'],
  power: ['Power\u2019s out. They\u2019re crankin\u2019 them guns by hand now.', 'Lights out. Them big guns just got slower than Sunday mornin\u2019.'],
  mast: ['Radio\u2019s dead. They can holler for help all they like.', 'Mast is down. They\u2019ll have to holler, and it\u2019s a big desert.'],
  postMore: ['Command post is gone. Git \u2019em all and the hunters quit.', 'There goes a command post. Bet that ruined somebody\u2019s supper.'],
  postLast: ['That was the last command post. No more hunters.', 'Last command post down. Ain\u2019t nobody left to be bossy. No more hunters.'],
  barracks: ['Barracks down. Ain\u2019t nobody else comin\u2019 outta there.', 'Barracks are gone. Somebody left the stove on, I reckon.'],
  bridge: ['Bridge is in the river. Let \u2019em swim.', 'That bridge is \u2019bout as useful now as a screen door on a submarine.', 'Bridge is down. Can\u2019t git there from here no more.'],
  sam: ['SAM site down. I can breathe again.', 'SAM site\u2019s down. Finer than frog hair.', 'That one\u2019s done. Cooked like a Sunday ham.'],
  hind: ['Scratch one hunter.', 'Hunter\u2019s down. Turns out he was all hat and no cattle.', 'Got him! I ain\u2019t gonna lie, I had my eyes shut.'],
  tank: [
    'Scratch one tank.',
    'That tank ain\u2019t gonna buff out.',
    'Tank\u2019s down. Deader than disco.',
    'You can put that one up on blocks in the yard.',
    'Tank\u2019s out. Look at that fella run. Like the porch was on fire.',
  ],
  fuel: ['Fuel. Always shoot the fuel.', 'Well butter my backside, that was a lotta fuel.', 'I\u2019ve seen church barbecues smaller than that.'],
  dryTruck: ['One of their trucks just rolled to a stop. Outta gas.', 'Outta gas in the middle of the road. My cousin does that every Friday.'],
  level2: ['They know we\u2019re here now. Expect more patrols.', 'Well, the cat\u2019s outta the bag, and it\u2019s mad. More patrols comin\u2019.'],
  level3: ['They\u2019re puttin\u2019 tanks with the convoys now. We\u2019re gittin\u2019 popular.', 'Tanks with the convoys now. Somebody\u2019s got their feathers ruffled.'],
  level4: ['They\u2019ll send hunters after us now. Knock out the command posts and they quit.', 'Now they\u2019re sendin\u2019 helicopters. Cut off the head, and that snake quits. Command posts.'],
  level4None: ['They\u2019d send helicopters now, if there was anybody left to say so.'],
  silentAlarm: ['They rung the alarm. Nobody outside can hear it.', 'Big ol\u2019 siren and no radio. All bark, no dog.'],
  help: [
    'They called for help. Trucks comin\u2019 from the {place}, {way} of here.',
    'They done called their cousins. Trucks from the {place}, {way} of here.',
    'Trucks from the {place}, {way} of here. More company than Thanksgivin\u2019.',
  ],
  // ---------- flying ----------
  edge: ['Ain\u2019t nothin\u2019 but sand out there. Turnin\u2019 us round.', 'That\u2019s the end of the map. Even the buzzards turned back.', 'More sand that way. I checked. Turnin\u2019 us round.'],
  edgeSea: ['Ain\u2019t nothin\u2019 but water out there. Turnin\u2019 us round.', 'I swim like a tractor. Turnin\u2019 us round.'],
  respawn: ['New helicopter. {n} left, countin\u2019 this one.', 'New helicopter. Still got that smell. {n} left, countin\u2019 this one.'],
  lastHeli: ['This here\u2019s the last helicopter. No pressure.', 'Last one, hoss. After this it\u2019s a mule.'],
  noRockets: ['Outta rockets. Home\u2019s that way.', 'Rockets are gone. I got half a sandwich I could throw. Home\u2019s that way.', 'Cupboard\u2019s bare. No more rockets.'],
  refuel: ['Free gas. Now that\u2019s Southern hospitality.', 'Fuel. Somebody else paid for it, so it burns sweeter.'],
  rearm: ['Racks are full again.', 'Full racks. I\u2019m grinnin\u2019 like a possum eatin\u2019 a sweet tater.'],
  // ---------- the winch ----------
  hover: ['I see \u2019em. Hover right over and I\u2019ll drop the winch.', 'There they are. Hold her still up top and I\u2019ll do the fishin\u2019.'],
  one: ['That\u2019s one. Hold her steady.', 'Got one. He\u2019s a keeper. Hold her steady.'],
  two: ['That\u2019s two. Keep her still.', 'Two. Ain\u2019t nobody been sick yet. Keep her still.'],
  three: ['Three. Nearly there.', 'Three. Tighter than a tick back there.'],
  all: ['That\u2019s all of \u2019em. Take us home.', 'That\u2019s everybody. One of \u2019em called shotgun. Take us home.'],
  full: ['We\u2019re full. Home, then back for the rest.', 'Full as a tick on a hound. Home, then back for the rest.'],
  noSeats: ['Ain\u2019t no seats left. Take these home first.', 'Can\u2019t put ten pounds of taters in a five pound sack. Home first.'],
  lostCrew: ['We lost \u2019em. I got no joke for that.'],
  lostLoad: ['We lost the load! It\u2019s down there somewhere.', 'Well, shoot. It come off the hook! It\u2019s down there somewhere.'],
  sunkLoad: ['It went in the water. That\u2019s that.', 'Straight to the bottom. The catfish can have it.'],
  // ---------- jobs ----------
  start: [
    'Everything out there leans on somethin\u2019 else. Pick a job and I\u2019ll point.',
    'Four jobs, then the big one. This ain\u2019t my first rodeo. Pick one and I\u2019ll point.',
  ],
  free: ['Everything out there leans on somethin\u2019 else. Find what, and break it.'],
  peace: ['Free flight. Mosey round all you like. I\u2019ll mind the coffee.'],
  truck: ['Two of \u2019em are on that truck! Shoot till it stops, then let it be.'],
  pen: ['Pen\u2019s open. Git over \u2019em and I\u2019ll drop the winch.', 'Well, that\u2019s one way to pick a lock. Git over \u2019em and I\u2019ll drop the winch.'],
  truckStopped: ['It\u2019s stopped. They\u2019re out. Go git \u2019em.', 'Whoa there. Truck\u2019s stopped, they\u2019re out. Go git \u2019em.'],
  truckAway: ['Truck made it to the base. We lost them two.'],
  truckBurnt: ['They were in that truck.'],
  codes: ['Got it. They ain\u2019t gonna like that. Fly gentle and take it home.', 'Got their codes. Fly like you\u2019re haulin\u2019 grandma\u2019s china.'],
  hunt: ['The commander\u2019s on the move. Few minutes and he\u2019s outta the country. Stop him.', 'Commander\u2019s leavin\u2019 early to beat the traffic. We\u2019re the traffic.'],
  huntDry: ['No fuel, no convoy. The commander\u2019s just sittin\u2019 in his car at the gate.'],
  huntLost: ['He\u2019s across the border.', 'He\u2019s across the border. He waved, too.'],
  huntRun: ['He\u2019s runnin\u2019 for it!', 'Look at him go! Like a raccoon with the porch light on!'],
  town: ['They\u2019re comin\u2019 for the town. Three bunches, by road. Git between them and the houses.'],
  group: ['Bunch {n} of 3, comin\u2019 from the {way}.', 'Here comes bunch {n} of 3, from the {way}. Uninvited and on time.', 'Bunch {n} of 3, {way}. Let\u2019s be bad neighbors.'],
  noGroups: ['Ain\u2019t nobody left to attack. That\u2019s one way to defend a town.'],
  townHurt: ['That town\u2019s takin\u2019 a whuppin\u2019 down there!'],
  final: ['That\u2019ll do. Just the warship left, over at the port. Let\u2019s go sink us a boat.', 'Only the warship left now, at the port. Biggest catfish I ever seen.'],
  plan: ['New plan: {job}.', 'That dog won\u2019t hunt. New plan: {job}.'],
  // ---------- the warship ----------
  shipRuns: ['Guns are gone, and she\u2019s runnin\u2019 for it. Hit both funnels. No funnels, no engines.', 'She\u2019s leavin\u2019 without payin\u2019. Hit both funnels. No funnels, no engines.'],
  shipStops: ['She\u2019s dead in the water. Hatches openin\u2019 up front. That\u2019s the ammunition. Shoot that.'],
  shipBlows: ['That was the magazine! Git clear, git clear!'],
  shipBack: ['She got out, and ran smack into our navy. Here she comes again. Second helpin\u2019.'],
  // ---------- when nothing happens ----------
  idle: [
    'I\u2019m nervous as a long-tailed cat in a room full of rockin\u2019 chairs. Don\u2019t mind me.',
    'Granddaddy said never fly with anybody braver than you. I shoulda asked.',
    'You can put your boots in the oven, but that don\u2019t make \u2019em biscuits. Think on it.',
    'It\u2019s hotter than a goat\u2019s behind in a pepper patch.',
    'My sister sells insurance. She won\u2019t sell me none.',
    'You fly real nice. I say that with one hand on the door.',
    'That rattle\u2019s normal. That other rattle\u2019s new.',
    'I got eleven landin\u2019s with you. Nine of \u2019em on purpose.',
    'This thing was built by the lowest bidder. I think about that a lot.',
    'Quieter than a mouse in church. I don\u2019t trust it.',
    'Somethin\u2019 smells burnt. Might be us. Might be lunch.',
    'We\u2019ll be home by supper, Lord willin\u2019 and the creek don\u2019t rise.',
    'Had a hound once, scared of thunder. Smartest one in the family.',
    'I spy with my little eye somethin\u2019 startin\u2019 with S. It\u2019s sand.',
    'If brains was gasoline, them fellas couldn\u2019t run an ant\u2019s scooter round a penny.',
    'Technically my shift ended an hour ago. I ain\u2019t one to complain.',
    'Uncle Dale got lost out here once. Course, he was lookin\u2019 for Tulsa.',
    'I\u2019m busier than a one-legged cat in a sandbox, in case you was wonderin\u2019.',
    'Mama wanted me to be a dentist. Folks shoot at dentists less.',
    'Ain\u2019t seen this much sand since cousin Earl tried to build a beach.',
  ],
} satisfies Record<string, string[]>;
export type Topic = keyof typeof LINES;
/** Remarks that may run out. Everything else starts over, because it also tells you something. */
export const ONCE: Topic[] = ['spotted', 'tank', 'fuel', 'hurt', 'flares', 'dryTruck', 'idle', 'refuel', 'rearm', 'hover'];
/** Somebody else than last time. */
export function hire(last = ''): string {
  const l = Object.keys(CREW).filter((n) => n !== last);
  return l[Math.floor(Math.random() * l.length)];
}
