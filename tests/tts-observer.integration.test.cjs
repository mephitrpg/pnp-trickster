const assert = require("node:assert/strict");
const test = require("node:test");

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
