import { expect } from "chai";

import { isRespelling, respellingToIpa } from "src/components/RespellingToIpa";

describe("RespellingToIpaTests", () => {
    const cases: [string, string][] = [
        ["MON-dree-ahn", "ˈmɒn.driː.ɑːn"],
        ["eev san lo-RON", "iːv sæn loʊˈrɒn"],
        ["zhahn ah-NOOY", "ʒɑːn ɑːˈnuːj"],
        ["FAH-bree", "ˈfɑː.briː"],
        ["goh-TAY", "ɡoʊˈteɪ"],
        ["kee-RYOO", "kiːˈrjuː"],
        ["BY-ron", "ˈbaɪ.rɒn"],
        ["uh-NUH-muh", "əˈnʌ.mə"],
        ["SHEH-vuh-lee-AY", "ˈʃɛ.və.liːˈeɪ"],
        ["KHAH-leed", "ˈxɑː.liːd"],
        ["CHAY-kawf", "ˈtʃeɪ.kɔːf"],
        ["yahn", "jɑːn"],
        ["NEER-zhoo", "ˈnɪər.ʒuː"],
        ["MEYE-tuh", "ˈmaɪ.tə"],
        ["SING-er", "ˈsɪŋ.ər"],
        ["gay-TAHN", "ɡeɪˈtɑːn"],
        // A silent final e
        ["duh STYLE", "də ˈstaɪl"],
        ["KITE", "ˈkaɪt"],
        ["MAKE-er", "ˈmeɪk.ər"],
        ["TAY-oh von DOOZ-burk", "ˈteɪ.oʊ vɒn ˈduːz.bərk"],
        // From real packets
        ["wun-joe", "wən.dʒoʊ"],
        ["OCKS-ah-FOSS-fih-tayn", "ˈɒks.ɑːˈfɒs.fɪ.teɪn"],
        ["toh-nah-TEE-ooh", "toʊ.nɑːˈtiː.uː"],
        ["roh-MAHN-tzuh", "roʊˈmɑːn.tsə"],
        ["KAH-deece", "ˈkɑː.diːs"],
        ["ben-zim-uh-DA-zoles", "bɛn.zɪm.əˈdɑː.zoʊlz"],
        ["PUR-sulls", "ˈpɜːr.səls"],
        ["or-DEN duh shval-REE", "ɔːrˈdɛn də ʃvælˈriː"],
    ];

    for (const [guide, ipa] of cases) {
        it(`${guide} → ${ipa}`, () => {
            expect(respellingToIpa(guide)).to.equal(ipa);
        });
    }

    it("marks the stress only on syllables written in capitals", () => {
        expect(respellingToIpa("a-NAH")).to.equal("ɑːˈnɑː");
        expect(respellingToIpa("a-nah")).to.equal("ɑː.nɑː");
    });

    it("leaves a guide that isn't a plain respelling as written", () => {
        for (const guide of ["rhymes with cat", "like the French", '"kah"', "/ˈmɒn/", "2nd syllable stressed", ""]) {
            expect(isRespelling(guide), guide).to.be.false;
            expect(respellingToIpa(guide)).to.equal(guide);
        }
    });

    it("drops apostrophes", () => {
        expect(respellingToIpa("dah-NAHN'")).to.equal("dɑːˈnɑːn");
    });
});
