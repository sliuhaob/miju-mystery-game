import assert from "node:assert/strict";
import test from "node:test";

const localWorker = new URL("../dist/server/index.js", import.meta.url);

async function request(caseId, inputs, expected = 200) {
  const body = JSON.stringify({action:"solo",caseId,inputs});
  const target = process.env.MIJU_TEST_SERVER;
  const origin = target?.startsWith("http://127.0.0.1") ? new URL(target).origin : "https://sliuhaob.github.io";
  const init = {method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body};
  const response = process.env.MIJU_TEST_SERVER
    ? await fetch(new URL("/api/room",process.env.MIJU_TEST_SERVER), init)
    : await (await import(localWorker.href)).default.fetch(new Request("http://localhost/api/room",init), {
        ASSETS:{ fetch:async()=>new Response("missing",{status:404}) },
      },{ waitUntil(){}, passThroughOnException(){} });
  const data = await response.json();
  assert.equal(response.status,expected, JSON.stringify(data.error));
  assert.equal(response.headers.get("Access-Control-Allow-Origin"),origin);
  return data.solo;
}

for (const caseId of ["fog-v2","snow-v1"]) {
  const snow = caseId === "snow-v1";
  const interviews = snow ? [
    ["s1-script","s1-knife","s1-door","s1-receipt","s1-ticket"],
    ["s2-contract","s2-pay","s2-lift","s2-pin","s2-punch"],
  ] : [
    ["r1-clock","r1-contract","r1-corpse","r1-hatch","r1-letter"],
    ["r2-witness","r2-tide","r2-tea","r2-autopsy","r2-photo"],
  ];
  const pairs = snow ? [
    ["s1-body","s1-knife"],["s1-cue","s1-monitor"],["s2-audio","s2-tape"],
    ["s2-pin","s2-path"],["s2-contract","s2-pay"],
  ] : [
    ["r1-corpse","r1-telegram"],["r1-hatch","r1-key"],["r2-tide","r2-oil"],
    ["r2-spring","r1-letter"],["r2-seal","r2-autopsy"],
  ];
  const records = snow ? {
    enter:["20:06","蓝幕"],impact:["20:08","风声"],pass:["20:10","检修灯"],
    speech:["20:12","独唱"],voice:["20:14","落雪"],bow:["20:16","谢幕"],
  } : {
    tea:["22:30","22:10"],shot:["22:40","22:20"],photo:["22:41","22:21"],
    telegram:["22:46","22:26"],clock:["23:00","22:40"],witness:["23:03","22:43"],
  };
  const answers = snow ? ["程岚","铜质奖杯","布景检修门","20:08","陆北"] :
    ["许雾生","改装信号枪","潮汐暗渠","标准时间 22:40","许雾生"];

  test(caseId + " solo case validates investigation, decisions, recovery and alternate outcomes", async () => {
    const inputs = [];
    const play = (...moves) => request(caseId, inputs.concat(moves));
    const intro = await play();
    assert.equal(intro.role.role,snow ? "叶听澜" : "林晚钟");
    assert.equal(intro.scenes.length,0);
    assert.equal(intro.role.secondAct,undefined);
    assert.equal(intro.review,undefined);
    assert.equal(intro.people.length,5);
    inputs.push({kind:"begin"});
    const first = await play();
    assert.equal(first.scenes.length,9);
    await request(caseId,[...inputs,{kind:"choice",open:true}],409);
    await request(caseId,[...inputs,{kind:"search",id:interviews[1][0]}],409);
    await request(caseId,[...inputs,{kind:"seal",answers,placements:[]}],409);
    inputs.push(...first.scenes.map(c=>({kind:"search",id:c.id})));
    const ask = (evidence,index)=>({kind:"ask",index,evidence});
    const link = ids => ({kind:"link",ids});
    inputs.push(...interviews[0].map((_,i)=>ask("",i)));
    await request(caseId,[...inputs,ask(interviews[0][1],0)],409);
    await request(caseId,[...inputs,link([pairs[0][0],pairs[1][0]])],409);
    inputs.push(...interviews[0].map(ask),...pairs.slice(0,2).map(link));
    const fork = await play({kind:"choice",open:false});
    inputs.push({kind:"choice",open:true});
    const second = await play();
    assert.ok(second.role.secondAct);
    assert.notEqual(second.decision.response,fork.decision.response);
    assert.equal(second.scenes.length,18);
    inputs.push(...second.scenes.filter(c=>c.round===2).map(c=>({kind:"search",id:c.id})));
    inputs.push(...interviews[1].map(ask),...pairs.slice(2).map(link));
    const end = await play();
    assert.equal(end.found.length,18);
    assert.equal(end.people.every(p=>p.replies.length===3),true);
    assert.equal(end.review,undefined);
    assert.deepEqual(await play(),end);
    const placements = end.challenge.events.map(e=>records[e.id]);
    const seal = {kind:"seal",placements,answers};
    const result = await play(seal);
    assert.equal(result.review.truth.murderer,answers[0]);
    assert.equal(result.review.score,100);
    assert.equal(result.review.epilogues.length,6);
    const bad = await play({...seal,answers:[intro.role.role,...answers.slice(1)]});
    assert.equal(bad.review.score,75);
    assert.notEqual(bad.review.ending,result.review.ending);
    await request(caseId,[...inputs,seal,seal],409);
  });
}
