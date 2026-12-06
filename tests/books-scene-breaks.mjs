import test from "node:test";
import assert from "node:assert/strict";
import { insertSceneBreak } from "../lib/books/text-styles.ts";
import { prepareParagraphs, isSceneBreak, sceneBreakText } from "../lib/books/interior-design.ts";

test("inserts a standalone scene break without replacing existing text",()=>{
  const body="First scene.\n\nNext scene.";
  for(const offset of [12,13,14]){
    const next=insertSceneBreak(body,offset);
    assert.equal(next.body,"First scene.\n\n◇\n\nNext scene.");
    assert.equal(next.caret,next.body.indexOf("Next scene."));
    for(const autoFormat of [true,false]){
      assert.deepEqual(prepareParagraphs(next.body,autoFormat).map(p=>p.scene),[false,true,false]);
    }
  }
});

test("preserves formatting ranges and keeps a scene marker unformatted",()=>{
  const next=insertSceneBreak("FirstNext",5,[{start:0,end:9,kind:"bold"},{start:5,end:9,kind:"italic"}]);
  assert.equal(next.body,"First\n\n◇\n\nNext");
  assert.deepEqual(next.textStyles,[{start:0,end:5,kind:"bold"},{start:10,end:14,kind:"bold"},{start:10,end:14,kind:"italic"}]);
  assert.equal(next.caret,10);
});

test("supports empty drafts, trailing insertions and CRLF manuscripts",()=>{
  assert.equal(insertSceneBreak("",0).body,"◇\n\n");
  assert.equal(insertSceneBreak("End.",4).body,"End.\n\n◇\n\n");
  const body="First\r\n\r\nNext";
  const next=insertSceneBreak(body,5);
  assert.equal(next.body,"First\r\n\r\n◇\r\n\r\nNext");
  assert.equal(next.caret,next.body.indexOf("Next"));
});

test("honors existing scene-break appearance settings",()=>{
  assert.ok(isSceneBreak("◇"));
  assert.ok(isSceneBreak("* * *"));
  assert.equal(isSceneBreak("She saw a diamond."),false);
  assert.equal(sceneBreakText("◇","original"),"◇");
  assert.equal(sceneBreakText("◇","diamond"),"◇");
  assert.equal(sceneBreakText("◇","stars"),"✦  ✦  ✦");
});
