// The base commander, on the radio as "November Romeo actual". A gruff old warhorse: short sentences, everything out there is a
// personal insult, and he would rather bite the cigar in half than say well done twice. What to do always comes before the grumbling.
// {words} in braces are filled in. The co-pilot's lines are in lines.ts.
import type { ZoneId } from './campaign';

/** The name over his lines. */
export const ACTUAL = 'November Romeo actual';
const ZONE_ORDER: ZoneId[] = ['coast', 'canyon', 'delta', 'oil'];

/** What each job sounds like, in the order of the zones: the order itself, then what to know about it. One entry serves every zone. */
export const ORDERS = {
  fuel: [
    ['I\u2019ve got a fuel depot that\u2019s still standing, and it\u2019s ruining my morning.', '{n} left to burn. Do that, and two minutes later their trucks are lawn ornaments.'],
    ['Somebody hid a fuel depot in my canyons and thought I wouldn\u2019t notice.', 'I noticed. {n} to burn. Stay low going in, their long-range launcher is watching the sky.'],
    ['Their boats and trucks all drink at one fuel depot. I want that bar closed.', '{n} to burn. No fuel, no patrols. Simple enough for a general.'],
    ['A country full of oil, and they still keep it all in one depot. Geniuses.', '{n} to burn. It\u2019ll light up half the desert, so don\u2019t hang around to admire it.'],
  ],
  radar: [
    ['Their radar has been staring at me since breakfast. Poke it in the eye.', 'With the radar down, their missiles go half blind. Do it before you try anything brave.'],
    ['There\u2019s a radar up on the rocks telling everybody where you are. I find that rude.', 'Break it, and their missile sites have to squint.'],
    ['They put a radar out in that swamp. Mosquitoes weren\u2019t bad enough, apparently.', 'Knock it down and the missiles lose half their reach.'],
    ['It\u2019s dark out there, and their radar doesn\u2019t care. I do.', 'Take it down. Then the dark works for us and not for them.'],
  ],
  power: [
    ['There\u2019s a power station out there with my name on it. Go and scratch it off.', 'No power, and their big guns turn like my mother-in-law. Slowly, and complaining.'],
    ['Every gun in those canyons turns on a motor, and every motor hangs on one power station.', 'Break it. Let them crank by hand. Builds character.'],
    ['Their power station is humming. I can practically hear it from my tent.', 'Make it stop. Their guns get slow without it.'],
    ['You see those searchlights? I\u2019m sick of them. Go and pull the plug.', 'One power station, and every base on its line goes dark for good.'],
  ],
  command: [
    ['Somewhere out there is a command post full of officers. I never liked officers.', 'Flatten it. That\u2019s where their hunter helicopters get their orders.'],
    ['They run this whole circus from a command post. I want the tent down.', 'Expect flak. Expect tanks. Expect me to be unhappy if you come back with it standing.'],
    ['Their command post is still sending orders. I\u2019d like it to stop mid-sentence.', 'Take the guns first, then the building. And mind the boats on the way.'],
    ['Their command post works nights. So do we.', 'Put it out of business. The hunters get their orders there. No desk, no hunters.'],
  ],
  barracks: [
    ['There\u2019s a barracks out there, full, and every man in it is coming for you sooner or later.', 'Make it sooner, and make it one-sided. No barracks, no reinforcements.'],
    ['I count one barracks too many in those canyons. The right number is none.', 'Knock it down, and nobody comes running when they call for help.'],
    ['They\u2019ve got a barracks on dry ground. Best real estate in the delta, and I want it empty.', 'Bring it down. That\u2019s where their reinforcements sleep.'],
    ['Lights out was an hour ago, and that barracks is still lit. Go and enforce it.', 'Bring it down and their reinforcements stop.'],
  ],
  sam: [
    ['There\u2019s a missile site out there, and I\u2019m tired of writing letters about it.', 'Come in low, keep a hill between you and it, and pop up close.'],
    ['One of their missile sites is still breathing. Fix that.', 'Stay low till you\u2019re on top of it. Up high you\u2019re a duck, and I\u2019m short of ducks.'],
  ],
  mast: [
    ['Their radio mast never shuts up. I know the feeling, I\u2019m married.', 'Drop it. Then they can sound every alarm they like and nobody will come.'],
    ['Cut down their radio mast. I want them shouting out of windows.', 'No radio, no help from the next base over.'],
  ],
  bridge: [
    ['I want a bridge in the river. I don\u2019t care how it gets there.', 'Their trucks need it. We don\u2019t. Big hits near the middle.'],
  ],
  rescue: [
    ['Four of ours are sitting in a pen out there. That stops today.', 'Clear the guards, break the pen, winch them up. If a truck leaves with some, stop it. Don\u2019t burn it.'],
    ['They\u2019ve got four of our people locked up in the rocks. I take that personally.', 'Guards first, then the pen, then the winch. Watch for a truck. I want it stopped, not cooked.'],
    ['Four of ours are in a prison camp in that swamp. I don\u2019t leave people in swamps.', 'Guards, pen, winch, home. If any go off in a truck, shoot to stop it, not to end it.'],
    ['Four of ours are behind wire tonight. I want them eating my terrible food by morning.', 'Mind the lights. Guards, pen, winch. If a truck runs with some of them, stop it gently.'],
  ],
  codes: [
    ['There\u2019s a crate of radio codes at their mast. I want to read their mail.', 'Hook it, lift it, bring it home. The codes tell us where the big target is soft.'],
    ['They keep their codes in a crate under that radio mast. In a crate. Unbelievable.', 'Winch it out and fly gentle. They\u2019ll want it back, and they won\u2019t ask nicely.'],
    ['Go and steal their radio codes. If anybody asks, I said borrow.', 'Crate by the mast. Hook it, bring it home. It\u2019ll tell us where to hit the big one.'],
    ['Their codes are sitting by the mast, and the night watch is half asleep. You know what to do.', 'Lift the crate out, carry it home, stay out of the lights. It tells us how to hurt Viper.'],
  ],
  hunt: [
    ['Their commander is packing his bags. I owe that man something, and it isn\u2019t a goodbye card.', 'Clock starts when you take off. Find his convoy on the road and hit the staff car.'],
    ['Their commander is driving out through my canyons. Nobody told him about the rocks.', 'Clock starts when you take off. Drop some boulders on the road, then get the staff car.'],
    ['Their commander thinks he\u2019s leaving the delta. I\u2019d like to discuss that with him.', 'You\u2019re off, he\u2019s off. Catch the convoy and stop the staff car before the border.'],
    ['Their commander is making a run for it in the dark. He left the headlights on. Bless him.', 'Clock starts when you take off. Find the convoy, hit the staff car.'],
  ],
  protect: [
    ['They mean to burn down {place}. I had a decent cup of coffee there once. They don\u2019t get to.', 'Three groups, by road. Get between them and the houses, and mind where you shoot.'],
    ['{place} is next on their list. Folks there gave my boys water. Nobody touches it.', 'Three groups on the road. Hit them early, before they can see a front door.'],
    ['{place} is about to have visitors with guns. The kind that don\u2019t wipe their feet.', 'Three groups, by road. Stop every one of them short of the houses.'],
    ['{place} is asleep, and three groups of thugs are driving over to wake it up.', 'Look for headlights on the road. Hit them out there, not between the houses.'],
  ],
  crew: [
    ['One of our helicopters went down, and the crew\u2019s still out there. Go and get them.', 'Two of them. They know where there\u2019s a spare helicopter, and you fly like you\u2019ll need one.'],
  ],
  skiff: [
    ['There\u2019s a patrol boat tied up, all alone. I want it. Don\u2019t ask why. I like boats.', 'Hook it, lift it, bring it here. Swing it into a tree and it comes out of your pay.'],
  ],
  secret: [
    ['They\u2019ve hidden some secret weapon in a slot canyon. I\u2019d like to know what we\u2019re all so scared of.', 'Hook it and bring it out between the walls. Slowly. It\u2019s narrow, and I\u2019m not paying for paint.'],
  ],
  crate: [
    ['Smugglers left a crate out there. Finders keepers. That\u2019s military law, look it up.', 'Hardly any guards. Hook it, bring it home, and we never had this conversation.'],
  ],
  boat: [
    ['There\u2019s a hospital boat trying to reach the sea. Anybody who shoots at it answers to me.', 'Stay close to it. Three attacks on the way down, by water. Sink every one.'],
  ],
  well: [
    ['One of those wells has been burning for a week. I can\u2019t sleep with that light in my tent.', 'There\u2019s a big charge by your pad. Hook it, drop it right on the flame. Then leave. Quickly.'],
  ],
  platform: [
    ['There\u2019s a platform on fire, and four oil workers on top of it. They didn\u2019t sign up for this.', 'Boats first, then the winch. It won\u2019t stand long once you\u2019re there, so don\u2019t dawdle.'],
  ],
  tanker: [
    ['They parked a full tanker truck out in the open. I\u2019m short on fuel and long on nerve.', 'Hook it and carry it home. One good hit and it blows, so don\u2019t get hit. That\u2019s an order.'],
  ],
  spy: [
    ['I\u2019ve got a man near their main base. He doesn\u2019t exist, and I want him back.', 'He won\u2019t show himself while you\u2019re lit up. Stay in the dark, coming and going.'],
  ],
  finalShip: [
    ['That\u2019s enough damage to get their attention. One thing left: that blasted warship in the port.', 'Guns first, then the engine stacks when she runs, then the hatches. Put her on the bottom.'],
  ],
  finalTrain: [
    ['Good. Now for that armored train. It\u2019s been rolling past my window all week.', 'You can\u2019t hurt it moving. Break the track in front of it, and take it apart when it stops.'],
  ],
  finalDam: [
    ['Now we finish it. That dam up north. Their main base sits right underneath it. Imagine that.', 'Sink the boats on the lake. Shut the town\u2019s flood gate. Then blow all three gates. In that order.'],
  ],
  finalViper: [
    ['Viper\u2019s sitting over the refinery, waiting for you. Been a pain in my neck since the spring.', 'Guns work, slowly. A fuel tank going up next to him works a lot better. Go and shut him up.'],
  ],
} satisfies Record<string, [string, string][]>;
export type Order = keyof typeof ORDERS;

export const WORDS = {
  done: [
    'That\u2019s done. Don\u2019t let it go to your head.',
    'I saw that from here. Not bad. Not good either. Not bad.',
    'Fine. That\u2019s one less thing keeping me up at night.',
    'Good. My coffee tastes better already. It\u2019s still terrible.',
    'That\u2019ll do. I\u2019ve crossed it off with my good pencil.',
    'Outstanding. If anybody asks, I said adequate.',
    'Well, look at that. You can follow orders.',
  ],
  people: ['They\u2019re home. Good work. That\u2019s all I\u2019ve got to say about that.', 'Our people are back. I\u2019m not crying, it\u2019s the sand.', 'That\u2019s how it\u2019s done. Get them some soup.'],
  failed: ['That one got away from us. Shake it off.', 'Well, that went sideways. Happens. Not twice, though.', 'I\u2019ve had better mornings. So have you. Move on.'],
  lost: ['We lost people today. I\u2019ll write the letters. You keep flying.'],
  swap: ['New plan. {job}.'],
  nudge: [
    'You\u2019ve got no job, and I\u2019ve got a whole map of them. Pick one.',
    'I\u2019m not paying for sightseeing. Open the map and pick a job.',
    'You\u2019re burning my fuel out there. Pick a job, any job.',
    'Still here. Still waiting. The map, pilot. Pick something.',
  ],
  won: ['That\u2019s it. It\u2019s over. Come home, and I might even open the good bottle.'],
} satisfies Record<string, string[]>;

const NUMBERS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const say = (words: string, fill: Record<string, string>) => {
  const s = words.replace(/{(\w+)}/g, (_, k: string) => fill[k] ?? '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** What he says when you take a job: who is speaking, the order, and what to know. */
export function briefing(what: Order, zone: ZoneId, left = 0, place = ''): string[] {
  const l: readonly (readonly [string, string])[] = ORDERS[what];
  const i = ZONE_ORDER.indexOf(zone);
  const fill = { place, n: `${NUMBERS[left] ?? left} ${left === 1 ? 'tank' : 'tanks'}` };
  const [order, know] = l[i % l.length].map((w) => say(w, fill));
  // Not every time the same way
  return [`${['This is November Romeo actual.', 'November Romeo actual.'][(what.length + i) % 2]} ${order}`, `${know} Actual out.`];
}
export const word = (w: string, job: string): string => say(w, { job });
