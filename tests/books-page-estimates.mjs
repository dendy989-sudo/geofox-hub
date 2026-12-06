import test from "node:test";
import assert from "node:assert/strict";
import { estimateFinalPages } from "../lib/books/page-estimates.ts";
test("projects unwritten chapters from the measured current book",()=>{
 assert.equal(estimateFinalPages(240,60000,30,60),480);
 assert.equal(estimateFinalPages(240,60000,30,30),240);
});
test("uses optional final word count, including planned cuts",()=>{
 assert.equal(estimateFinalPages(240,60000,30,60,90000),360);
 assert.equal(estimateFinalPages(240,60000,30,60,45000),180);
 assert.equal(estimateFinalPages(241,60000,30,60,60001),242);
});
test("does not invent estimates without a written manuscript",()=>{
 assert.equal(estimateFinalPages(0,0,0,63,100000),null);
});
