const assert = require("node:assert/strict");
const test = require("node:test");

test("explicit bounds refresh restores scale and mass, skips unsafe objects, and never repeats in normal polling", {skip: process.env.PNP_TTS_LUA_TESTS !== '1'}, async () => {
  const {collectMeasurements, measurementScript} = await import('../scripts/tts-measure.mjs');
  const scriptFactory = requestId => `
local actualSend=sendExternalMessage
local _G={}
local Time={time=0}
local timers={}
local Wait={time=function(fn) table.insert(timers,fn); return #timers end,stop=function() end}
local function copy(v) return {x=v.x,y=v.y,z=v.z} end
local function mock(guid,flags)
 local scale={x=.5,y=1,z=.5}
 local physical={x=.5,y=1.000000119,z=.5}
 local mass=19
 local stale=true
 local calls=0
 local transform={get=function() return copy(physical) end,set=function() error("Root Transform writes are forbidden in TTS") end}
 local body={get=function() return mass end,set=function(key,v) mass=v end}
 local obj={}
 obj.getGUID=function() return guid end
 obj.getName=function() return guid end
 obj.getData=function() return {GUID=guid,Name="Custom_Token",Transform={scaleX=physical.x,scaleY=physical.y,scaleZ=physical.z},
  CustomImage={ImageURL="https://mock/"..guid,CustomToken={Thickness=.1}},
  ChildObjects=flags.plain and {} or {{GUID="child"}},States=flags.states and {two={GUID="state"}} or nil} end
 obj.getScale=function() return copy(scale) end
 obj.setScale=function(v) calls=calls+1; scale=copy(v); physical=copy(v); mass=100; stale=false; if flags.fail and calls==1 then error("simulated setter failure") end end
 obj.getComponent=function(kind) if kind=="Transform" then return transform elseif kind=="Rigidbody" then return body end end
 obj.getVisualBoundsNormalized=function() return {size={x=stale and 9 or 2,y=.2,z=2}} end
 obj.isSmoothMoving=function() return false end
 obj.getQuantity=function() return -1 end
 obj.getAttachments=function() return flags.plain and {} or {{}} end
 obj.getComponentsInChildren=function() return {{},{}} end
 obj.held_by_color=flags.moving and "White" or nil
 obj.loading_custom=flags.loading or false
 return obj,function() return calls,mass,physical,scale end
end
local object,values=mock("good",{})
local state,stateValues=mock("state",{states=true})
local moving,movingValues=mock("moving",{moving=true})
local loading,loadingValues=mock("loading",{loading=true})
local plain,plainValues=mock("plain",{plain=true})
local failing,failingValues=mock("failing",{fail=true})
local unselected,unselectedValues=mock("unselected",{})
local getAllObjects=function() return {object,state,moving,loading,plain,failing,unselected} end
local captured
local sendExternalMessage=function(message) captured=JSON.decode(message.payload) end
do
${measurementScript(requestId, {refreshBounds: ['good','state','moving','loading','plain','failing','missing']})}
end
local calls,mass,physical,scale=values()
assert(calls==2 and mass==19)
assert(physical.x==.5 and math.abs(physical.y-1.000000119)<.000001 and physical.z==.5)
assert(scale.x==.5 and scale.y==1 and scale.z==.5)
local failedCalls,failedMass,failedPhysical,failedScale=failingValues()
assert(failedCalls==2 and failedMass==19 and math.abs(failedPhysical.y-1.000000119)<.000001 and failedScale.x==.5)
assert(stateValues()==0 and movingValues()==0 and loadingValues()==0 and plainValues()==0)
assert(unselectedValues()==0,"refreshed an object outside the explicit GUID scope")
assert(captured.events.boundsRefreshed==1)
local good
local failed={}
for _, row in ipairs(captured.objects) do if row.guid=="good" then good=row end end
for _, row in ipairs(captured.errors) do if row.reason=="bounds_refresh_failed" then failed[row.guid]=true end end
assert(good.size.x==2)
assert(failed.state and failed.moving and failed.loading and failed.failing and failed.missing)
do
${measurementScript(requestId)}
end
for _, fn in ipairs(timers) do fn() end
assert(values()==2,"normal polling repeated the explicit refresh")
actualSend({payload=JSON.encode({source="pnp-trickster-tts-bounds-v1",requestId=${JSON.stringify(requestId)},objects={{guid="bounds-refresh-tests-passed"}}})})
`;
  const result = await collectMeasurements({scriptFactory});
  assert.equal(result.objects[0].guid, 'bounds-refresh-tests-passed');
});

// All game globals are shadowed. No real callbacks or game objects change.
// Opt in while a scripted mod is open: PNP_TTS_LUA_TESTS=1 node --test ...
test("Lua observer records events, preserves handlers, retries geometry and restores its lease", { skip: process.env.PNP_TTS_LUA_TESTS !== "1" }, async () => {
  const { collectMeasurements, measurementScript, MEASUREMENT_EVENTS } = await import("../scripts/tts-measure.mjs");
  const scriptFactory = requestId => `
local actualSend = sendExternalMessage
local _G = {}
local Time = {time = 0}
local timers, timerId = {}, 0
local Wait = {
  time = function(fn, delay, repeats)
    timerId = timerId + 1; timers[timerId] = {fn = fn, repeats = repeats}; return timerId
  end,
  stop = function(id) timers[id] = nil end
}
local function flush()
  local copy = {}
  for id, timer in pairs(timers) do copy[id] = timer end
  for id, timer in pairs(copy) do
    if timers[id] then
      if timer.repeats ~= -1 then timers[id] = nil end
      timer.fn()
    end
  end
end
local scale = 1
local object = {
  getGUID = function() return "mock" end,
  getData = function() return {GUID = "mock", Name = "Custom_Model", LuaScript = "private", Transform = {scaleX = scale}, CustomMesh = {MeshURL = "mock.obj"}, ContainedObjects = {{GUID = "inside", LuaScript = "private"}}} end,
  getName = function() return "Mock" end,
  getVisualBoundsNormalized = function() return {size = {x = 2 * scale, y = 3, z = 4}} end,
  getScale = function() return {x = scale, y = 1, z = 1} end,
  getQuantity = function() return -1 end,
  getAttachments = function() return {} end
}
local visible = {object}
local getAllObjects = function() return visible end
local captured
local sendExternalMessage = function(message) captured = JSON.decode(message.payload) end
local names = {${MEASUREMENT_EVENTS.map(name => JSON.stringify(name)).join(",")}}
local originals = {}
local shouldThrow = false
for _, name in ipairs(names) do
  local handler = function(a, b)
    if shouldThrow then error("original-handler-error") end
    assert(a == "arg" and b == 3); return "preserved", false, nil, 42
  end
  originals[name] = handler; _G[name] = handler
end
do
${measurementScript(requestId)}
end
assert(#captured.objects == 1)
assert(#captured.contained == 1)
assert(captured.runtimeObjects[1].LuaScript == nil)
assert(captured.runtimeObjects[1].ContainedObjects[1].LuaScript == nil)
local observer = _G.__pnpTricksterMeasurements
local firstWrapper = _G.onObjectSpawn
for _, name in ipairs(names) do
  local a, b, c, d = _G[name]("arg", 3)
  assert(a == "preserved" and b == false and c == nil and d == 42, name)
  assert(observer.events[name] == 1, name)
end
shouldThrow = true
local ok, err = pcall(_G.onObjectRotate, "arg", 3)
assert(not ok and string.find(tostring(err), "original%-handler%-error"))
shouldThrow = false
flush()
object.loading_custom = true
assert(#observer.capture().objects == 0)
assert(observer.capture().errors[1].reason == "loading")
object.loading_custom = false; scale = 2
flush()
assert(observer.capture().objects[1].size.x == 4)
_G.onObjectEnterContainer("arg", 3)
visible = {}; flush()
do
${measurementScript(requestId)}
end
assert(_G.onObjectSpawn == firstWrapper, "observer installed twice")
assert(#captured.objects == 0)
assert(#captured.observed == 1)
assert(captured.observed[1].size.x == 4)
do
${measurementScript(requestId, { reset: true })}
end
assert(_G.onObjectSpawn ~= firstWrapper, "reset did not replace the old observer")
assert(#captured.observed == 0, "reset restored historical readings")
assert(#captured.objects == 0, "reset invented a reading for contained objects")
local replacement = function() return "replacement" end
_G.onObjectDrop = replacement
Time.time = 21; flush()
assert(_G.__pnpTricksterMeasurements == nil)
assert(_G.onObjectDrop == replacement)
assert(_G.onObjectSpawn == originals.onObjectSpawn)
assert(next(timers) == nil)
actualSend({payload = JSON.encode({source = "pnp-trickster-tts-bounds-v1", requestId = ${JSON.stringify(requestId)}, objects = {{guid = "lua-observer-tests-passed"}}})})
`;
  let data;
  for (let attempt = 0; attempt < 5; attempt++) {
    try { data = await collectMeasurements({ scriptFactory }); break; }
    catch (error) {
      if (error.message !== "TTS_EDITOR_BUSY" || attempt === 4) throw error;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
  }
  assert.equal(data.objects[0].guid, "lua-observer-tests-passed");
});
