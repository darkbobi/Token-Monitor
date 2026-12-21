'use strict'
const {weekly}=require('../scripts/weekly.cjs'),assert=require('node:assert/strict')
const H=3600000,W=168*H,date=Date.now(),reset=date+100*H
function row(at,pct,r=reset){return {at,source:'log',windows:[{minutes:10080,pct,reset:r}]}}
const T=date-60*H
const past=Array.from({length:7},(_,i)=>row(T-W+i*H,100-i,reset-W))
const old=past.map(p=>({t:p.at,i:90,o:10,c:85}))
const curr=Array.from({length:12},(_,i)=>row(T+i*H,100-i,reset+(i%2?1000:0)))
const ev=curr.map(p=>({t:p.at,i:190,o:10,c:120}))
function at(n){return weekly([...past,...curr.slice(0,n+1)],[...old,...ev.slice(0,n+1)],date)}
assert.equal(at(0).full,10000)
assert.equal(at(0).weight,0)
assert.equal(at(1).full,11000)
assert.equal(at(2).left,120*98)
assert.equal(at(10).full,20000)
assert.equal(at(11).samples,11)
assert.equal(at(11).total,2400)
assert.equal(weekly([curr[0]],[],date).full,null)
assert.equal(weekly(curr,ev,reset+2000),null)
assert.equal(weekly([curr[0],row(T+H,0)],ev,date).left,0)
assert.equal(weekly([curr[0],curr[1]],ev,date).history.count,0)
assert.equal(weekly([curr[0],curr[1],row(T+2*H,99)],ev,date).samples,1)
assert.equal(weekly([curr[0],row(T+H,65),row(T+2*H,100)],ev,date).samples,0)
assert.equal(weekly([curr[0],row(T+H,98)],ev,date).unit,100)
console.log('Forecast fixtures OK')

const sparse=weekly([...past,...curr.slice(0,1)],old.slice(1,2),date)
assert.equal(sparse.history.count,0)
assert.equal(sparse.full,null)
