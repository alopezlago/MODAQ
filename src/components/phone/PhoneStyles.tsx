import * as React from "react";

/**
 * The phone view's stylesheet, plus what MODAQ's own dialogs need to fit a phone. Plain CSS: it is mostly layout and
 * media queries, and the dark theme is a swap of variables.
 */
export function PhoneStyles(): JSX.Element {
    return <style>{css}</style>;
}

const css = `
.mq-ph{--guide:#7a4d00;--bg:#f3efe6;--surface:#fffdf7;--ink:#17130d;--muted:#6d6456;--line:#17130d;--soft:#ddd5c5;--shadow:#17130d;--accent:#4338b8;--fill:#4f44c9;--faint:#776e5f;--edge:rgba(23,19,13,.28);--glass:rgba(243,239,230,.8);--glass-fill:rgba(79,68,201,.84);--glass-btn:rgba(255,253,247,.88);--wrong:#c0271f;--right:#2a7347;
position:fixed;inset:0;z-index:2000;box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column;background:var(--surface);color:var(--ink);font-family:'Atkinson Hyperlegible Next','Segoe UI',system-ui,sans-serif;font-size:16px;line-height:1.35;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent}
.mq-ph.dark{--bg:#1b1814;--surface:#25211b;--ink:#efe7d8;--muted:#aba08d;--line:#cfc5b3;--soft:#474036;--shadow:#6f6554;--accent:#a99fff;--fill:#5a4fd4;--faint:#8d826f;--guide:#f2c060;--edge:rgba(0,0,0,.6);--glass:rgba(27,24,20,.8);--glass-fill:rgba(90,79,212,.84);--glass-btn:rgba(37,33,27,.88)}
.mq-ph *{box-sizing:border-box}
.mq-ph button{font:inherit;color:inherit;margin:0;cursor:pointer;touch-action:manipulation}
.mq-ph button:disabled{opacity:.4;cursor:default}
.mq-ph button:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.mq-ph-q{font-family:var(--question-font)}
.mq-ph-link{flex:none;min-height:44px;padding:0 8px;border:0;background:transparent;color:var(--accent)!important;font-weight:700!important}
.mq-ph-head{flex:none;height:52px;display:flex;align-items:center;gap:10px;padding:0 16px 0 20px;border:0;border-bottom:1px solid var(--soft);background:var(--bg);text-align:left}
.mq-ph-head-q{flex:none;font-weight:800;font-size:18px;white-space:nowrap}
.mq-ph-head-q.alone{flex:1}
.mq-ph-head-team{flex:1 1 0;align-self:stretch;display:flex;align-items:center;gap:8px;min-width:0;padding-left:10px;border-left:1px solid var(--soft)}
.mq-ph-head-team span{flex:1;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-size:14px;line-height:1.15;overflow-wrap:anywhere}
.mq-ph-head-team b{flex:none;font-size:22px;line-height:1}
.mq-ph-head-q,.mq-ph-head-team b,.mq-ph-num{font-family:'Bricolage Grotesque',system-ui,sans-serif;font-variant-numeric:tabular-nums}
.mq-ph-dot{flex:none;width:12px;height:12px;border-radius:50%;background:var(--wrong)}
.mq-ph-chev{flex:none}
.mq-ph-scroll{position:relative;flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;padding:14px 20px 18px;background:linear-gradient(var(--surface),var(--surface)) bottom/100% 14px no-repeat local,linear-gradient(transparent,var(--edge)) bottom/100% 14px no-repeat scroll;overscroll-behavior:contain}
.mq-ph-scroll.held{overflow:hidden}
.mq-ph-scroll.paged{overflow:hidden;touch-action:none;background:var(--surface)}
.mq-ph-mask{position:absolute;left:0;right:0;z-index:1;background:var(--surface)}
.mq-ph-scroll.measuring .mq-ph-mask{display:none}
.mq-ph .mq-ph-bar.buzzed .mq-ph-go.back{border-color:#fff;color:#fff}
.mq-ph-next[hidden]{display:none}
.mq-ph-next{position:relative;overflow:hidden}
.mq-ph-next span{position:relative}
.mq-ph-next i{position:absolute;inset:0;background:rgba(0,0,0,.28);transform-origin:0 0;animation:mq-ph-leave linear both}
@keyframes mq-ph-leave{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.mq-ph .mq-ph-go.back{min-width:48px;padding:0;display:grid;place-items:center}
.mq-ph-out{display:flex;gap:8px}
.mq-ph-out a{flex:1 1 0;min-width:0;min-height:44px;display:flex;align-items:center;gap:8px;padding:4px 10px;border:1px solid var(--soft);border-radius:4px;color:var(--accent);font-weight:700;text-decoration:none;line-height:1.15}
.mq-ph-out span{min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
.mq-ph-out svg{flex:none}
.mq-ph-seg{display:flex;flex:none;border:2px solid var(--line);border-radius:4px;overflow:hidden}
.mq-ph .mq-ph-seg button{min-height:44px;padding:0 12px;border:0;border-left:2px solid var(--line);background:var(--surface);font-weight:700}
.mq-ph .mq-ph-seg button:first-child{border-left:0}
.mq-ph .mq-ph-seg button.on{background:var(--fill);color:#fff}
.mq-ph .mq-ph-seg button:focus-visible{outline-offset:-4px}
.mq-ph-scroll::-webkit-scrollbar{display:none}
.mq-ph-text{overflow-wrap:break-word}
.mq-ph-words{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.mq-ph-w{display:inline-block;border-radius:3px;cursor:pointer}
.mq-ph-w.heard{color:var(--faint)}
.mq-ph-w.here{background:var(--soft)}
.mq-ph-w.wrong{box-shadow:inset 0 -3px 0 var(--wrong)}
.mq-ph-w.right{box-shadow:inset 0 -3px 0 var(--right)}
.mq-ph-w.on{background:var(--fill);color:#fff;box-shadow:0 0 0 3px var(--fill)}
.mq-ph-w.on *{color:#fff!important}
.mq-ph-aside{color:var(--muted);font-size:.8em}
.mq-ph-nowrap{white-space:nowrap}
.mq-ph-guided{display:inline-block;max-width:100%;white-space:normal;text-align:center;text-indent:0}
.mq-ph-guide{display:block;padding-top:.25em;line-height:1.05;font-weight:500;word-spacing:.25em;color:var(--guide)}
.mq-ph-guide b{font-weight:800}
.mq-ph-guided-words{display:block;border-bottom:2px solid var(--guide)}
.mq-ph-end{color:var(--muted);font-size:.8em}
.mq-ph-menu{position:absolute;z-index:3;left:10px;right:14px;max-width:560px;margin:0 auto;border:2px solid var(--line);border-radius:8px;box-shadow:4px 4px 0 var(--shadow);background:var(--glass);overflow:hidden auto;line-height:1.35}
.mq-ph-pick{padding:2px 12px 12px}
.mq-ph-pick.tight{padding:5px 8px 8px}
.mq-ph-pick.tight .mq-ph-cols{gap:4px 8px}
.mq-ph-pick.tight .mq-ph-col{row-gap:4px}
.mq-ph-pick.tight .mq-ph-col>b{align-self:center;-webkit-line-clamp:1;min-height:24px;line-height:24px;font-size:14px;overflow-wrap:anywhere}
.mq-ph-pick.tight .mq-ph-col:nth-child(2)>b{padding-right:40px}
.mq-ph-pick.tight .mq-ph-cell{min-height:42px}
.mq-ph .mq-ph-x{position:absolute;top:0;right:0;z-index:1;width:46px;min-height:32px;padding:0;display:grid;place-items:center}
.mq-ph-pick-head{display:flex;align-items:center;gap:6px;margin-bottom:4px}
.mq-ph-pick-head div{flex:1;min-width:0;font-weight:700}
.mq-ph-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 12px}
.mq-ph-col{display:grid;grid-template-rows:subgrid;row-gap:6px}
.mq-ph-col>b{align-self:end;font-size:15px;line-height:1.2;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.mq-ph-cell{display:grid;grid-template-columns:42px minmax(0,1fr) 42px;min-height:48px;min-width:0;border:2px solid var(--line);border-radius:5px;overflow:hidden;background:var(--glass-btn)}
.mq-ph-cell.out{border-style:dashed}
.mq-ph .mq-ph-cell button{border:0;padding:0;background:transparent;display:grid;place-items:center}
.mq-ph .mq-ph-cell button:focus-visible{outline-offset:-3px}
.mq-ph .mq-ph-cell .no{order:1;background:var(--wrong);color:#fff}
.mq-ph .mq-ph-cell .yes{order:3;background:var(--right);color:#fff}
.mq-ph .mq-ph-cell .mq-ph-name{order:2;padding:2px;line-height:1.1;font-weight:600;text-align:center;overflow-wrap:anywhere}
.mq-ph-cell.out .mq-ph-name{font-weight:400}
.mq-ph .mq-ph-team{min-height:60px;min-width:0;padding:2px 12px;border:2px solid var(--line);border-radius:4px;background:var(--glass-btn);font-size:18px;line-height:1.1;font-weight:700;text-align:center;overflow-wrap:anywhere}
.mq-ph-note{grid-column:1/-1;font-size:15px;color:var(--ink)}
.mq-ph-who{display:flex;align-items:center;gap:4px;padding:7px 8px 8px 14px;background:var(--glass-fill);color:#fff}
.mq-ph-who button{border:0;background:transparent;min-height:44px}
.mq-ph-who-name{flex:1;min-width:0;padding:0;text-align:left}
.mq-ph-who-name b{display:block;font-family:'Bricolage Grotesque',system-ui,sans-serif;font-weight:800;font-size:26px;line-height:1.1;overflow-wrap:anywhere}
.mq-ph-who-name span{display:block;font-size:15px;line-height:1.2}
.mq-ph-who-clear{flex:none;padding:0 8px;font-weight:700!important}
.mq-ph-rule{display:flex;flex-direction:column;gap:8px;padding:8px 14px 14px 12px}
.mq-ph-near{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) minmax(0,1fr);gap:8px;align-items:center}
.mq-ph .mq-ph-near button{height:48px;min-width:0;padding:0;display:grid;place-items:center;border:2px solid var(--line);border-radius:4px;background:var(--glass-btn);-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.mq-ph .mq-ph-near button:active{background:var(--fill);border-color:var(--fill);color:#fff}
.mq-ph .mq-ph-near button[aria-disabled=true]{opacity:.35}
.mq-ph-near span{min-width:0;padding:8px 4px;border-radius:4px;background:var(--glass-btn);font-family:var(--question-font);font-size:19px;font-weight:700;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mq-ph-verdict{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.mq-ph .mq-ph-verdict button{min-height:56px;padding:0 4px;border:2px solid var(--line);border-radius:4px;box-shadow:3px 3px 0 var(--shadow);color:#fff;font-family:'Bricolage Grotesque',system-ui,sans-serif;font-weight:800;font-size:20px}
.mq-ph .mq-ph-verdict .no{background:var(--wrong)}
.mq-ph .mq-ph-verdict .yes{background:var(--right)}
.mq-ph .mq-ph-verdict .now{outline:3px solid var(--ink);outline-offset:3px}
.mq-ph-host{flex:none;max-height:34vh;overflow-y:auto;padding:0 20px;font-size:16px;background:var(--surface)}
.mq-ph-host:empty{display:none}
.mq-ph-answer{position:relative;z-index:2;flex:none;font-size:calc(19px + var(--answer-change,0px));line-height:1.3}
.mq-ph-fold{display:flex;align-items:center;gap:8px;padding:9px 20px 10px;border-top:1px solid var(--soft);background:var(--surface)}
.mq-ph-clamp{flex:1;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.mq-ph-label{color:var(--muted)}
.mq-ph-answer .mq-ph-link,.mq-ph-part .mq-ph-link{min-height:48px;margin-right:-8px;font-family:'Atkinson Hyperlegible Next','Segoe UI',system-ui,sans-serif;font-size:16px}
.mq-ph-full{position:absolute;left:0;right:0;bottom:0;overflow-y:auto;display:flex;align-items:flex-end;gap:8px;padding:11px 20px 10px;border-top:2px solid var(--line);background:var(--surface)}
.mq-ph-full>div{flex:1;min-width:0;align-self:flex-start}
.mq-ph-full .mq-ph-link{position:sticky;bottom:0;background:var(--surface)}
.mq-ph-bar{flex:none;min-height:80px;display:flex;align-items:center;gap:8px;padding:6px 20px;padding-bottom:max(6px,env(safe-area-inset-bottom));border-top:2px solid var(--line);background:var(--bg);line-height:1.2}
.mq-ph-bar.buzzed{background:var(--fill);color:#fff}
.mq-ph-bar.buzzed .mq-ph-last,.mq-ph-bar.buzzed .mq-ph-link{color:#fff!important}
.mq-ph-status{flex:1;min-width:0;overflow-wrap:anywhere}
.mq-ph-status b{display:block;font-family:'Bricolage Grotesque',system-ui,sans-serif;font-size:17px}
.mq-ph-bar.buzzed .mq-ph-status b{font-family:'Bricolage Grotesque',system-ui,sans-serif;font-weight:800;font-size:20px}
.mq-ph-last{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;font-size:15px;color:var(--muted)}
.mq-ph .mq-ph-next{flex:none;max-width:46%;min-height:48px;padding:0 16px;border:2px solid var(--line);border-radius:4px;box-shadow:3px 3px 0 var(--shadow);background:var(--surface);color:var(--ink);font-family:'Bricolage Grotesque',system-ui,sans-serif;font-weight:800;font-size:16px}
.mq-ph .mq-ph-go{flex:none;min-height:48px;min-width:64px;padding:0 12px;border:2px solid var(--accent);border-radius:4px;background:transparent;color:var(--accent);font-weight:700}
.mq-ph .mq-ph-next.up{background:var(--fill);color:#fff}
.mq-ph-aim{position:absolute;z-index:3;pointer-events:none;width:280px;height:56px;display:flex;align-items:center;justify-content:center;gap:9px;padding:0 10px;overflow:hidden;border:2px solid var(--line);border-radius:8px;box-shadow:4px 4px 0 var(--shadow);background:var(--bg);font-family:var(--question-font);font-size:22px;white-space:nowrap;color:var(--muted)}
.mq-ph-aim b{padding:1px 7px;border-radius:3px;background:var(--fill);color:#fff;font-size:28px;font-weight:400}
.mq-ph-leadin{margin-bottom:.7em}
.mq-ph-part{margin-bottom:.6em}
.mq-ph-part-answer{display:flex;align-items:center;gap:8px;margin-top:2px}
.mq-ph-part-answer,.mq-ph-folded{font-size:calc(1em + var(--answer-change,0px))}
.mq-ph-part-answer>div,.mq-ph-folded>button:first-child{flex:1;min-width:0}
.mq-ph-marks,.mq-ph-part-answer>.mq-ph-marks{flex:none;display:flex;gap:8px}
.mq-ph-part-answer.wide{display:flow-root}
.mq-ph-part-answer.wide>.mq-ph-marks{float:right;margin:2px 0 2px 10px}
.mq-ph-scroll.measuring .mq-ph-part .mq-ph-clamp{display:block;overflow:visible}
.mq-ph-scroll.measuring .mq-ph-part .mq-ph-link{display:none}
.mq-ph-folded{display:flex;align-items:center;gap:8px;margin-bottom:.4em}
.mq-ph-folded>button:first-child{min-height:46px;padding:0;border:0;background:transparent;line-height:1.2;text-align:left}
.mq-ph .mq-ph-mark{flex:none;width:48px;height:46px;padding:0;border:2px solid var(--line);border-radius:4px;background:var(--surface);color:var(--ink)}
.mq-ph-mark svg{display:block;margin:0 auto}
.mq-ph .mq-ph-mark.no.on{background:var(--wrong);color:#fff}
.mq-ph .mq-ph-mark.yes.on{background:var(--right);color:#fff}
.mq-ph-bounce{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px;font-family:'Atkinson Hyperlegible Next','Segoe UI',system-ui,sans-serif;font-size:16px}
.mq-ph .mq-ph-bounce button{min-height:44px;padding:0 12px;border:2px solid var(--line);border-radius:4px;background:var(--surface);font-weight:600}
.mq-ph .mq-ph-bounce button.on{background:var(--right);color:#fff}
.mq-ph .mq-ph-shade{position:absolute;z-index:4;inset:0;border:0;background:rgba(0,0,0,.45)}
.mq-ph-sheet{position:absolute;z-index:5;left:0;right:0;bottom:0;max-height:92%;overflow-y:auto;overscroll-behavior:contain;padding:18px 20px max(22px,env(safe-area-inset-bottom));background:var(--surface);border-top:2px solid var(--line);display:flex;flex-direction:column;gap:18px}
.mq-ph-teams{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 20px}
.mq-ph-teams h3{display:flex;justify-content:space-between;gap:8px;margin:0 0 4px;font-size:18px;overflow-wrap:anywhere}
.mq-ph-teams p{display:flex;justify-content:space-between;gap:8px;margin:0;overflow-wrap:anywhere}
.mq-ph .mq-ph-person{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:42px;padding:2px 0;border:0;border-top:1px solid var(--soft);background:transparent;text-align:left;line-height:1.15}
.mq-ph-person span:first-child{min-width:0;overflow-wrap:anywhere;text-decoration:underline;text-decoration-color:var(--soft);text-underline-offset:3px}
.mq-ph .mq-ph-person.out{color:var(--muted)}
.mq-ph-set{display:flex;align-items:center;gap:8px}
.mq-ph-set>span{flex:1}
.mq-ph-set small{display:block;font-size:15px;color:var(--muted)}
.mq-ph .mq-ph-btn.on{background:var(--fill);color:#fff}
.mq-ph .mq-ph-btn,.mq-ph-set select{min-height:48px;min-width:52px;padding:0 14px;border:2px solid var(--line);border-radius:4px;background:var(--surface);color:var(--ink);font:inherit;font-weight:700}
.mq-ph-set select{flex:1;min-width:0;font-size:16px}
.mq-ph-ss.wide{overflow-x:auto}
.mq-ph-ss table,.mq-ph-lines table{width:100%;border-collapse:collapse;font-size:15px;line-height:1.25}
.mq-ph-ss table{table-layout:fixed}
.mq-ph-ss.wide table{table-layout:auto}
.mq-ph-ss.wide th[scope=col]{min-width:124px}
.mq-ph-ss thead th{position:sticky;top:-19px;z-index:1;padding:6px 8px;background:var(--surface);box-shadow:inset 0 -2px 0 var(--line);text-align:left;vertical-align:bottom}
.mq-ph-ss thead th:first-child{width:40px}
.mq-ph-ss td{padding:5px 8px;border-top:1px solid var(--soft);border-left:1px solid var(--soft);vertical-align:top}
.mq-ph-ss tbody th{padding:0;border-top:1px solid var(--soft);vertical-align:top}
.mq-ph-ss th>div,.mq-ph-ss td>div{display:flex;justify-content:space-between;gap:6px}
.mq-ph-ss th>div>span,.mq-ph-ss td>div>span:first-child{min-width:0;overflow-wrap:anywhere}
.mq-ph-ss th .mq-ph-num{font-size:20px;line-height:1}
.mq-ph .mq-ph-ss tbody button{width:100%;min-height:44px;padding:0;border:0;background:transparent;color:var(--accent);font-weight:700;font-size:16px}
.mq-ph-ss tr.on td,.mq-ph-ss tr.on th{background:var(--bg)}
.mq-ph-ss .same{color:var(--muted)}
.mq-ph-ss i{display:inline-block;min-width:15px;font-style:normal;font-weight:700}
.mq-ph-ss .yes{color:var(--right)}
.mq-ph-ss .no,.mq-ph-ss .neg b{color:var(--wrong)}
.mq-ph.dark .mq-ph-ss .yes{color:#7fd6a0}
.mq-ph.dark .mq-ph-ss .no,.mq-ph.dark .mq-ph-ss .neg b{color:#ff9a8f}
.mq-ph-lines th,.mq-ph-lines td{padding:7px 4px;border-top:1px solid var(--soft);text-align:right}
.mq-ph-lines thead th{border-top:0;color:var(--muted)}
.mq-ph-lines th:first-child{padding-left:0;text-align:left;overflow-wrap:anywhere}
.mq-ph-lines tbody th{font-weight:400}
.mq-ph-lines thead th:first-child{color:var(--ink);font-size:17px}
.mq-ph-rows{display:flex;flex-direction:column}
.mq-ph-rows h4{margin:14px 0 2px;font-size:15px;color:var(--muted);overflow-wrap:anywhere}
.mq-ph-rows h4:first-child{margin-top:0}
.mq-ph .mq-ph-row{display:flex;align-items:center;gap:10px;width:100%;min-height:50px;padding:6px 0;border:0;border-top:1px solid var(--soft);background:transparent;text-align:left}
.mq-ph-row>span{flex:1;min-width:0;overflow-wrap:anywhere}
.mq-ph-row small{display:block;font-size:15px;color:var(--wrong);font-weight:700}
.mq-ph.dark .mq-ph-row small{color:#ff9a8f}
.mq-ph-back{display:flex;align-items:center;gap:8px;font-weight:700}
.mq-ph-plain{padding:20px;font-size:18px}
@media (max-width:350px){.mq-ph-cell{--name-room:222px}.mq-ph-cell{grid-template-columns:34px minmax(0,1fr) 34px}.mq-ph-head{padding:0 10px 0 12px;gap:7px}.mq-ph-head-team{padding-left:7px}.mq-ph .mq-ph-verdict button{font-size:17px}.mq-ph-verdict{gap:12px}}
@media (max-height:480px){.mq-ph-pick .mq-ph-link{min-height:38px}.mq-ph-head{height:42px}.mq-ph-bar{min-height:58px}.mq-ph-clamp{-webkit-line-clamp:1}.mq-ph-scroll{padding-top:8px;padding-bottom:10px}.mq-ph-fold{padding-top:2px;padding-bottom:2px}.mq-ph-last{-webkit-line-clamp:1}.mq-ph-menu.rule{display:flex;max-width:680px}.mq-ph-menu.rule .mq-ph-who{flex:1;min-width:0}.mq-ph-menu.rule .mq-ph-rule{flex:1.3;padding:8px 14px 10px}.mq-ph .mq-ph-verdict button{min-height:46px}.mq-ph-cols.teams{grid-template-columns:repeat(auto-fit,minmax(120px,1fr))}.mq-ph .mq-ph-team{min-height:46px}.mq-ph-teams{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (min-width:700px){.mq-ph-text,.mq-ph-fold,.mq-ph-full{width:100%;max-width:680px;margin-left:auto;margin-right:auto}}
body.modaq-phone{overflow:hidden}
.mq-to-phone{display:block;width:calc(100% - 20px);min-height:48px;margin:8px 10px;border:2px solid currentColor;border-radius:4px;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer}
@media (max-width: 600px) {
    .ms-Modal .ms-Dialog-main, .ms-Dialog-main, .ms-Modal-main {
        min-width: 0 !important;
        max-width: calc(100vw - 16px) !important;
        width: calc(100vw - 16px) !important;
        max-height: calc(100% - 16px) !important;
    }
    /* New Game: one team under the other, with room for names */
    .ms-Dialog-main div:has(> .ms-FocusZone > .team-name-entry) {
        display: block !important;
    }
    .ms-Dialog-main .ms-FocusZone:has(> .team-name-entry) {
        padding: 5px 0;
    }
    .ms-Dialog-main .ms-List-cell .ms-TextField {
        flex: 1;
    }
    /* Under 16 px, iPhones zoom the page in on a tapped box */
    .ms-Dialog-main input,
    .ms-Dialog-main textarea {
        font-size: 16px;
    }
    [aria-label="Note an erratum"] {
        width: calc(100vw - 16px) !important;
        max-width: none !important;
    }
    [aria-label="Note an erratum"] [data-key-hint] {
        display: none;
    }
    [aria-label="Note an erratum"] button {
        min-height: 44px;
        min-width: 44px;
    }
}
`;
