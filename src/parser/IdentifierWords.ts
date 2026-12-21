// Word lists for TossupIdentifier, counted from about 37,000 questions in the hsquizbowl.org packet archive.

// Words that follow "he", "she", "it" or "they" more often than they end a "this ..." (verbs and adverbs: "include",
// "famously", "call"): after "this poem" one starts the clue.
export const likelyVerbs: Set<string> = new Set(
    (
    "abandoned abandons abducts abolished about above absorb absorbed absorbs accepted accepts accidentally " +
    "accompanied accompanies accompany accomplished according accuses achieve achieved achieves acidic acquire " +
    "acquired acquires across acted activates acts actually adapted add added address addressed adds adhere adheres " +
    "administered admired admires admits admitted admonished adopt adopted adopts advanced advances advise advised " +
    "advises advocated advocates affect affected affects after again against aggregate agreed agrees aimed ain all " +
    "allegedly alleges allied allow allowed allows almost along alongside alphabetically already also always " +
    "amassed ambush amended among amount an analogized analyzed analyzes and angered angers angrily annexed " +
    "announced announces annoyed answered answers anticipated any apart apologize apologized apparently appealed " +
    "appeals appear appeared appears appended applied applies appointed approached appropriately are aren arguably " +
    "argue argued argues arises arose around aroused arrange arranged arranges arrested arrests arrive arrived " +
    "arrives articulated as ascended ascends ask asked asks assassinated assaulted assaults assembled assert assess " +
    "assign assigned assisted assists associated associates assumed assumes asymptotically at ate atop attacked " +
    "attacks attain attains attempt attempted attempts attend attended attends attracts attributed authored " +
    "authorized avenged avenges avoid avoided awaits awake awakens awarded away awkwardly awoke back backed " +
    "backfires bad baited balanced ballroom bangs banished banned barely barred based basically bathed battled be " +
    "bears beat beats beautiful became because become becomes becoming been before befriended befriends beg began " +
    "begin begins begun beheaded beheads behind being believe believed believes belong belonged belongs bemoans " +
    "benefit bent besieged betrayed better between beyond big bind binds bit bite blamed blames blasphemous " +
    "blatantly bleeds blew blocked blocks bloom blow blows boasted boils bonded boots borders bore borrowed borrows " +
    "both bothers bought bounces bound bow bowls box break breaks breathe breathed bribed bridged briefly brigade " +
    "bring brings broadcasts broke brought bubbled build builds built bullied buried buries burn burned burns " +
    "bursts busted but buy buys by calculate calculates call called callously calls calmly came campaigned can " +
    "cannot captured captures card care cares carried carries carry carrying catalyzes catches categorized caught " +
    "caused causes cauterizes cease ceased ceded celebrate celebrated celebrates cemented centered centers centres " +
    "ceremonially certainly chaired challenged challenges championed change changed changes chants characterized " +
    "charted chased chases chastises cheated chewed chides choked choose chooses chops choreographed chose " +
    "chronicled chronicles circled circumvented cited cites claim claimed claims clamped clap clashed clasps " +
    "classified clear clearly clears cleaved click climaxes climb climbed climbs clings close closer closes clung " +
    "clutches co-founded co-hosted co-led co-names co-ruled co-sponsored co-wrote coerced cofactor coils " +
    "coincidentally coincides coined collaborated collapsed collapses collect collected collects collided combine " +
    "combined combines come comes commanded commands commemorated commemorates commercially commissioned commit " +
    "commits committed commonly commutes compared compares comparisons compatible compete competed compiled " +
    "complained complains complements complete completed composed composes comprise comprises concerned concerns " +
    "concluded concocted condemned conduct conducted conducts confer confers confesses confirms confiscated " +
    "conforms confronts confuses confusingly conjures connect connected connects conquered consider considerably " +
    "considered considers consolidated conspired constantly constitutes constructed consulted consume consumed " +
    "consumes contacts contain contained containing contains contemplated contemplates contest continually " +
    "continued contracts contradict contradicted contradicts contrasted contrasts contributed controlled controls " +
    "controversially convened converges converses converted converts convince convinced convinces convoked cool " +
    "copied correctly corrects correspond corresponded corresponds cost costs couch could couldn count couples " +
    "covered crack cracked cradled crafted crashed crashes create created creates credited cremated cried cries " +
    "criticised criticized criticizes critiqued critiques cross cross-dresses crossed crosses crushed cry " +
    "culminated culminates curated cured currently cursed curses cut cuts danced dares darker dated dates de deals " +
    "dealt debated debates debuted decayed decays deceived decide decided decides decimated declined declines " +
    "decomposes decorated decrease decreed decried decries dedicated deemed deeply defeat defeated defeats defended " +
    "defends defied defined defines definitely degenerate degrade deliberately delight delighted delivered delivers " +
    "demanded democratized demolished demonstrated demonstrates denies denotes denounce denounced denounces " +
    "departed departs depended depends depict depicted depicts deployed deposed derive derived derives descended " +
    "descends describe described describes designated designed desire desired desires despairs desperately despised " +
    "despite destroy destroyed destroys detailed details detained detect detected determine dethroned develop " +
    "developed develops deviate deviated devised devises devolved devours diabetes dictated did didn die died dies " +
    "differ differentiate differentiated differentiates differs difficult dined dines directed directly directs " +
    "disagree disagreed disappeared discourages discover discovered discovers discriminant discuss discussed " +
    "discusses disfigured disguised disguises dislike disliked dislikes dismembered dismissed dismisses disobeys " +
    "disowned disparaged dispatched displaced display displayed displays disputed disputes disrupts dissects " +
    "distinguished distinguishes distorted distracted distribute distributed diverge divide divided divides divorce " +
    "divorced divorces do documented does doesn doing dominated don donated done doomed doubts down downregulate " +
    "drafted dramatized dramatizes drank draws dreamed dressed dresses drew drifts drink drinks drives drop dropped " +
    "drops drove drown drowned drowns drunkenly dubbed dubs due dump dumped earlier earned earns easier easily easy " +
    "eat eats echoes edited effectively either eject ejects elected electrocuted elopes emancipated embarked " +
    "embarks embedded embrace embroidered emerge emerged emerges emit emits emphasized emphasizes empirically " +
    "employed employs empties enable enacted encircled encircles encompasses encounter encountered encounters " +
    "encouraged encourages end ended ends endured engage engaged engages engineered engineers engraved enjoy " +
    "enjoyed enjoys enlisted enraged enslaved ensured enter entered enters entrusted enumerated envisions envy " +
    "equals equated equates equilibrates equipped erected erroneously error errors erupts escape escaped escapes " +
    "eschewed especially espoused espouses established estimates even eventually ever evokes evolve evolved evolves " +
    "examine examined examines excavated exceed except exceptionally exchanged exchanges exclaimed exemplified " +
    "exempted exercised exercises exert exerts exhaustively exhibit exhibited exhibits exiled exiles existence " +
    "existing exists exit exited expand expanded expect expected expects experience experienced experiences " +
    "explained explains explicitly explode explodes explored exposed express expressed expresses extended extends " +
    "extracted face faced faces faded fail failed fails faints faked fakes falling falls falsely fame famously " +
    "fantasizes far fashioned fathered fear feared featured fed feed feeds feel feels feigns fell felt ferries " +
    "feuded few fictionalized fight fights figured filed filled fills filmed filter finale finally financed " +
    "financially find finds finished finishes fire fired fires first fished fit fits five flanked flayed fled flee " +
    "flees flew flies flings flirts flourished flows flunked focus focused focuses foiled fold follow followed " +
    "following follows foolishly for forbade forcibly forged forges forget forgets forgot formally formed formerly " +
    "forming forms formulate formulated fought found founded founds fractured frantically freaks free frees " +
    "frequently frightens from froze fulfilled fully fumbled funded furiously further fused gain gained gains " +
    "gambled gathered gave gaze generally generate generously gestures get gets give gives glows go goes going got " +
    "governed governs grabs gradually graduate graduated granted grants great grew grieves grow grows guarantees " +
    "guarded guards guess guide habitually had hailed halted handed handle handled hands hang hangs happened " +
    "happening happens happy harder harm has hasn hate hated hates hath have haven having headed heading healed " +
    "hear heard hears held help helped helps here heroically herself hid hide hides highlighted highlights himself " +
    "hired hires his hit hits hold holds honored hop hope hoped hopes hosted hosts houses hummed hung hunted hurt " +
    "hypersensitivity ideal identified identifies identify if ignited ignore ignored ignores illegal illustrated " +
    "illustrates imagine imagined imagines imagining imitated immediately immunity impacts impart imparts " +
    "implemented implicitly implied implored import imposes impossible impregnated imprisoned improves impulsively " +
    "inadvertently include included includes including incorporate incorporated incorporates incorrectly increase " +
    "increased increases independently indirectly induce induced induces inexplicably infamously infects " +
    "infiltrated infinitely inflict influenced informally informs infuriated ingeniously inhabit inhabits inherit " +
    "inhibit inhibits initially initiated initiates injures innovated inserted insist insisted insists inspire " +
    "inspired inspires installed instantly instead instigated instinctively instituted instructed instructs insults " +
    "integrates intended intends intentionally interact interacts interferes interpreted interprets interrupts " +
    "intersects interspersed interviewed interviews interwove intimate into introduced introduces intron " +
    "intuitively invaded invented investigated investigates invited invites involve involved involves involving " +
    "invulnerable ironically is isn isolated issued its joined joining joins jokes journeyed jumped just justified " +
    "justify keep keeps ken kept kicked kicks kidnapped kidnaps kill killed kills kindly kiss kissed kisses kneels " +
    "knew knocked knocks know known knows labeled labels lack lacked lacks laid lambasted lamented landed lands " +
    "later lauded laughed laughs launched lay lays lead leads leaked leans leant leaps learn learned learns leave " +
    "leaves led left legendarily lend lends lent less let lets licked lie lied lies lifted lifts like liked likely " +
    "likened likens likes limits linked links listen listening listens lists live lived lives loaned locked locks " +
    "long-term look looked looks loosely lose loses lost love loved loves lower lowers lusts made mailed mainly " +
    "maintain maintained maintains make makes managed manages manifests manipulate manipulated mans marched marches " +
    "marked marketed marks married marries marry mastered masturbates materially mathematically mature maximizes " +
    "may maybe mean means meant measured measures mediate meet meets memorably memorial mention mentioned mentions " +
    "merely merged met metastasize might migrated minimize minimizes miraculously misinterprets mispronounced miss " +
    "missed mist mistake mistaken mistakenly mistakes mistook mixed mixes mocked mockingly mocks modernized " +
    "monitors more morphed mortal mostly mounted mourns mouth move moved moves multiple multiplies murder murdered " +
    "murders mused must my mysteriously mythically named names narrates narrowly nationalized naturally near nearly " +
    "necessitated need needed needs negatively negotiated neither nested never nevertheless next nicknamed " +
    "nicknames nitrates no nominally normally not notably noted nothing noticed notices notoriously now nursed obey " +
    "obeyed obeys observe observed observes obsesses obsessively obtain obtained obtains occasionally occupied " +
    "occupy occurred occurs oddly of off offended offensive offer offered offers often omit omits omitted on once " +
    "only onto open opened opening openly opens operate operated opposed opposes opted optimize opts or orbits " +
    "ordered orders organize organized organizes originally originated originates oscillate ostensibly outlawed " +
    "outlined outlines outputs over overhears overlooked overruled oversaw overthrew overtook overturned owed owes " +
    "own owned owns paid painted paints paired panics parade paradoxically paralleled parodied parodies partake " +
    "participate participated participates partly partners pass passed passes past patronized pay pays peace peaks " +
    "peers penned per perceive perfected perform performed performs periodically permanently permit persists " +
    "personally personified persuaded petitioned photographed physically pick picks piles pioneered pitched placed " +
    "planned plans planted played plays plead pledged plots plowed plucked plucks plunged plus pointed poisoned " +
    "poked popular popularized portend portrayed portrays posed poses posited posits possess possessed possesses " +
    "possibly posted posters posts postulated pound pour practiced practices praise praised praises prays preached " +
    "preaches precedes predict prefaced prefer preferred prefers premiere premiered prepare prepared prepares " +
    "presented presents presided pressed presumably presumptuously presuppose pretend pretended pretends pretty " +
    "prevent prevented prevents previously primarily prints prior probably proceeds proclaim proclaimed produce " +
    "produced produces professes progresses prohibited prominently promise promised promises promote promoted " +
    "promotes prompt prompted promptly promulgated prone proper proposed proposes prosecuted protected protects " +
    "protested proved provide provided provides provoke provokes published publishes pull pulled pulls pumps " +
    "punches punctuates punishes punningly purchased purchases purified purposely pursue pursued pursues push " +
    "pushed put puts qualified quarreled quelled questioned questions quick quit quoted quotes radiate railed rain " +
    "raise raised raises rambles ran rang ranged ransacked raped rapidly rated raw razed reach reached reaches " +
    "react reacted reacts read reads ready real realised realize realized realizes really reanalyzed rearrange " +
    "rebels rebukes recalled recalls recants receive received receives recently recite recited reclines recognize " +
    "recognized recognizes reconciled reconnects reconquered record recorded records recount recounted recounts " +
    "recover recovered recovers recruit recruited redefined redemption rediscovered reduce reduces reenact refer " +
    "references referred refers reflect reflects reformed refract refuse refused refuses refuted refutes regains " +
    "regarded regards regrets regularly reimagines reinstated reject rejected rejects relate related relates relax " +
    "released releases relied relies relieved religious reluctantly rely remain remained remains remakes remark " +
    "remember remembered remembers reminded reminds remove removed removes renamed reneged renews repeatedly " +
    "repeats repel repelled replaced replaces replied replies reply repopulate reported reportedly reports " +
    "represent represented represents reproduced repulsed repurposes requested requests required requires rescues " +
    "resemble resembles reside resided resigned resistant resisted resists resolve resolves responded responds rest " +
    "rests resulted results retain retained retains retire retired retrieved retrieves return returned returns " +
    "reunites reused reuses revealed reveals revered reveres reverses revised revive revolutionized revolves " +
    "reworked rewrote rich ride rides rings ripped rise rises rob robs rode rolled rose rotates roughly routinely " +
    "rows rubbed ruined ruins ruled run runs sacked sacrifice sacrificed sacrifices safe said sailed saluted " +
    "salvaged sang sarcastically sat satirized satisfies satisfy saved saves saw say says scares schemes scored " +
    "screamed screams sculpted searched searches secrete secretion secretly secure secured seduced see seek seeking " +
    "seeks seem seemed seemingly seems sees seized selective self-assemble selfishly sell sells send sends sensed " +
    "sent separate separated separates serialized serve served serves serving sets settled severed severely sewed " +
    "sexually shall share shared shares shaved shield shifted shifts shines shipped shook shoots short-sold shortly " +
    "shot should shouldn shouted shouts shoved showed shows shut sided sidelined signed significantly signs " +
    "similarly simply simultaneously since sing sings sinks sit sits skip slaps slaughtered slay slayed slays sleep " +
    "sleeps slept slew slices slip slopes slowed slowly slows smart smashed smashes smears smell smells smile " +
    "smokes snaps sneaks snuck so soils sold someday somehow sometimes soon sought sowed sows spared sparked " +
    "spawned speaks spearheaded specially specifically specified spells spend spends spent spied spills spins spit " +
    "spits splintered split splits spoiled spoke sponsored spontaneously spot spots sprang spread spreading spreads " +
    "spun spurned stabbed stabs stacked staged stages stalk stand standardized standing stands stared stares " +
    "starred start started starts starved staunchly stay stayed stays steal steals stemmed stepped steps stick " +
    "still stimulates stipulates stir stitched stole stood stop stopped stops stored stormed strangled stressed " +
    "stresses stretched strive stronger struck struggled struggles stuck studied studies stunned stupidly styled " +
    "subdued submits submitted subscribed subsequently substitute succeeded succeeds successfully succumbed such " +
    "sucked sued suffer suffered suffering suffers summed summoned sunk superconductors superhydrophilic superseded " +
    "supplanted supplemented supplies supported supports supposed supposedly suppresses sure surrendered surround " +
    "surrounded surrounds survived survives survivorship suspended sustained swallow swallowed swapped swear swears " +
    "sweeps swing switched switches swore symbolized symbolizes synthesizes take taken takes taking talk talked " +
    "talks tang tapes taps target targeted taught teach teaches teamed tears technically tell tells temporarily " +
    "tend tended tends termed territorial terrorized than thank thanked thanks the themselves then theoretically " +
    "theorized therefore think thinks thinner this thought threatened threatens threw thrice through throughout " +
    "throw throws thrust thus tickled tied ties titled titles to today tolerated too took topped tore tosses touch " +
    "touched touches toured traced tracks tract traded trades traditionally tragically trained trampled transcended " +
    "transcribed transferred transfers transformed transforms transitioned transitions translated translates " +
    "transport transported transposed trapped travel traveled travelled travels treasures treat treated treats " +
    "tricked tricks tried tries triggers trips triumphantly truly trust try trying turn turned turns tutored " +
    "tweeted twice twists typically ultimately unable unclear under undergo undergoes undermines underneath " +
    "understand understands understood undertook underwent undoubtedly unexpectedly unfolded unified unilaterally " +
    "uniquely unite unites unknowingly unpleasant unsuccessfully until unusual unusually unwisely up updated upon " +
    "upsets upside upside-down urged urinates used useful uses using usually utilized utilizes utters vanish " +
    "vanished vaporizes venerates versus veteran veterans vetoed via viable viewed views violate violated violates " +
    "visit visited visits voices volunteered volunteers vomits vote voted vow vowed vulnerable waggle waited " +
    "waiting waits wake wakes walk walked walks wander wanders wanna want wanted wants warred was washed washes " +
    "wasn watch watched watches weaken weakened weaker wear wearing wears weaves weird well went wept were weren " +
    "when while whilst whipped whips whistles whom whose wields will win winds wins wish wished wishes with " +
    "withdrew within without withstood witness witnessed witnesses won wonders woos wore worked worshipped worships " +
    "would wouldn wounds wrapped wrestles write writes written wrong wrote yearns yelled yellow yells yet your"
    ).split(" ")
);

// Words that end a "this ..." at least three times, and more often than they follow a pronoun: "this novel Jane" ends
// at "novel".
export const likelyNouns: Set<string> = new Set(
    (
    "aaron abbreviation ability abraham absent accusations accused acid acids act action actions activist activity " +
    "actor actress adjective admiral advocate aesthetic affliction africa agency agent agreement album alcohol " +
    "alfred algorithm algorithms alice alkane alliance ally alpha amendment america american andrew animal animals " +
    "anion anomaly another anthropologist antibiotic apostle apparatus approach approximation archbishop " +
    "archipelago architect architecture area areas arguing argument arguments aria aristotle arrow art artery " +
    "articles articulation artist artists artwork artworks assassin assay asserted asserts astronomer astronomy " +
    "athlete atoms attack attitude attribute australia author authors autobiography avatar award backwards bacteria " +
    "ballad ballet band base battle beethoven beginning behalf behavior behaviour beings belief best beverage bias " +
    "bill biographies biome bird birds birth birthplace bishop black blue bodies body boltzmann bond bonds bone " +
    "bonus book books born borough boston bowl branch brand bridge britain brother brothers building buildings " +
    "buildup businesses calculus california caliph caliphate campaign canada cancer candidate capital captain " +
    "carbon carbons carthage cartoonist case cat catalyst catalysts category cathedral cause celebration cell " +
    "cellist cells century ceo ceremonies ceremony chain chairman champion chancellor channel character " +
    "characteristic characters charge charges chemical chemicals chemist chicago chief child childhood children " +
    "china chopin chord choreographer church cities city city-state civilisation civilization claiming clan class " +
    "clothing club co-author co-founder collaborator colleague collection collections colony color colors colour " +
    "colours columbus comedian comedy commander commodity community companion company competition competitions " +
    "complex component components composer composition compound compounds comprised conceived concept concepts " +
    "concerto condition conditions conductor confederacy configuration conflict conflicts conformation congressman " +
    "conqueror consist consisted consisting consists console consonants consort constant constellation construct " +
    "constructs contemporary contests context continent control controversy convicted corporation countries country " +
    "county couple cousin creation creations creator creature creatures crete crime crisis critic critique crop " +
    "culture currency cycle cyclic dance dancer dances data date daughter daughters day days death debate decade " +
    "declared declares decreases degree deities deity denied denomination depictions desert designer determined " +
    "developer device devices diagram diagrams dialogue dictator diet dimensions direction director disaster " +
    "disasters discipline disease diseases disorder disorders distinction distribution district division dna doctor " +
    "doctrine document documents dog domain donatello dozens dr drama dramatist driver drug drugs drummer duo " +
    "during dwellings dye dying dynasty each earth economics economist ecosystem ecosystems editor effect effects " +
    "effort egypt election electrons element elements eleusis emotion emperor empire empress enemy energy engineer " +
    "england english ensemble ensembles entirely entities entity environment enzyme enzymes epic episode epistle " +
    "epoch equal equation equations equivalent era essay establishment establishments ethiopia ethnicity eukaryotes " +
    "europe event events everything evidence example examples exchange exclaims execution exist experiment explorer " +
    "expression expressions facilities facility faction factor faculty faith family fashion fate father favor feat " +
    "feature features festival field figure figures film filmmaker films finland finlandia firm fish florence " +
    "florida flow flower flowers fluid fond food foodstuff force forces form format formations formula fort forward " +
    "founder framework france franchise freedom frenchman friend front fruit ftpa fuel function functions galaxies " +
    "galaxy game gas gatherings gene general generation genes genetics genre genus geometry giant girl gland goal " +
    "god goddess gods good goods government governor graphs group groups guy halogen happen he head hell her hermes " +
    "hero hers high him hinduism historian historiography history hobby holiday home homeland hormone horses host " +
    "hot house how humans hundreds husband hybridization hydrocarbon hymn hypothesis idea identity ideology illness " +
    "images implores in incident independence independent india individuals industry infinite information " +
    "infrastructure ingredient inhabitants initiative insects inside institutes institution institutions instrument " +
    "instruments integer interaction interactions intermediates intervals invasion ion ions islam island islands " +
    "isotope israel issue it item items itself jacob japan jazz jesse jesus job john joint joke journalist judge " +
    "jupiter justice key kind king kingdom knight knowledge label lady lake laments land landmark landmass language " +
    "languages large larger last last-in laureate law laws layer layers leader leaders league learning lebanon " +
    "legend legislation leptons lesbos letter letters levels life ligand ligands light line lines linguist liquid " +
    "located location locations logician london long lover low lydia macedon machines magazine mammals man manner " +
    "manufacturer many marking marriage mass master masterpiece match material materials math mathematician " +
    "mathematics matter maxwell mayor me measure mechanism medium meeting melody member members memoir memory men " +
    "mentor metal method methods metric mice michelangelo michigan mineral minerals minister mixture model " +
    "modification moieties molecule molecules monarch monster month moon morning moses most mother motion mountain " +
    "movement movements movie mr mrs much muhammad muscle muses museum music musical musician musicians mythology " +
    "name namesake narrator nation nationality native naturalist nature neighborhood nephew network " +
    "neurotransmitter newspaper newton nickname night non-zero nonzero north notation note notes noun novel " +
    "novelist novella novels number numbers object objects observance occupation occur occurrence occurrences " +
    "occurring offense office official one ontology opera operation operations operator opined opponent opus " +
    "orbital orbitals orchestra order organ organelle organelles organisation organism organisms organization " +
    "organizations organs origin otherwise out outfielder outside owner packet painter painting paintings pair " +
    "pairs paper paradigm paradise parameter paris park part particle particles partner parts party pathogen " +
    "pathway patron pattern paul peninsula people peoples performers period periods person peter pharaoh phase " +
    "phenomena phenomenon philadelphia philosopher philosophy photographer phrase phylum physician physicist " +
    "pianist piano pictures piece pieces pillar pioneer place places plan planck planet planets plant plants plato " +
    "play player playwright poem poems poet poetry poets point points pokemon policies policy politician polity " +
    "polygons polymer pope port portrait portraits portugal pose position possession possible post potential power " +
    "powers practice preacher predicts prefix premise present president prince princess principle principles prison " +
    "probability probe problem procedure procedures process processes proclaims producer product production " +
    "products profession professor program programme programs project prokaryotes property prophet proponent " +
    "protagonist protein proteins protocol province psychologist psychology publication purification puritan " +
    "purpose python quality quantities quantity queen question rabbi radiation range rapper reaction reactions " +
    "realist reasoning rebellion red reformer regime region regions relation relationship religion remarked remarks " +
    "representative residence resident resource result revolt right rights rite ritual rival river rnas road rock " +
    "rocks role rome rooms rosa rotation rule ruler rulers rules runtime russia sacrament saint saxony saxophonist " +
    "saying scale scandal scattering scenario scene scholar school science scientist scientists scotland scriptures " +
    "sculptor sculpture sea search season seat seattle secret secretary sect section sections senator sense " +
    "sentiment sequence sequences series service set setting settlement shakespeare shape shapes she shi ship show " +
    "sides sigmund sign signal signature silver singer singer-songwriter sister site sites situation size sketch " +
    "skill skin slogan slow small smaller society sociologist software soldier soldiers solids solution solvent " +
    "some someone son sonata song songs sort soul sound sounds south space spain speaker species specimen " +
    "spectroscopy speech spirits sport squared st stable stadium stage stance standard star stars state stated " +
    "statement statements states statesman stating statue status stimulus stories story strain strategy stream " +
    "street strength strings structure structures student studio study stuff style subfield subject subjects " +
    "substance substances successor sugar suite surfaces surname suspected sutra sweden symbol symbols symmetry " +
    "symphonies symphony symptom system systems tale tantalus task team teams technique techniques technology " +
    "telescope temperature term terms territory test tests text texts thailand that theater them theologian theorem " +
    "theories theorist theorizer theory therapy there thermodynamics theta they thing things thinker thorns those " +
    "thousands three time times tissue titan title together told tones tool tools top topic tossup tournament town " +
    "track tradition tragedian trait transformation translator treatise treaty trees tribe true tsar turnus two " +
    "type types union unit units university uruk use user utilitarianism value values variable variables vector " +
    "vehicle vehicles velocity venue verb verse vessel vessels vienna view village villain virus viruses vitamin " +
    "vocation volume wall war warned warriors wars washington water waterway waves way weapon weapons website what " +
    "where which who wife winner wizard woman women wood word words work workers works world wrestler writer year " +
    "yossarian you youtuber zero zeus"
    ).split(" ")
);
