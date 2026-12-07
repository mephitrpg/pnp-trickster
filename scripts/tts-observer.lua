-- Regular captures never edit scripts or change game objects. Bounds refresh
-- is a separate, explicit one-shot action before the observer is installed.
-- A lease restores event handlers when the browser stops renewing it.
local requestId = __REQUEST_ID__
local boundsRefreshed, boundsRefreshErrors = 0, {}
__REFRESH_BOUNDS__
local observer = _G.__pnpTricksterMeasurements
if __RESET__ and observer then observer.stop(); observer = nil end
if observer and observer.version ~= 2 then observer.stop(); observer = nil end
if not observer then
  observer = {version = 2, history = {}, events = {}, handlers = {}, expires = Time.time + 20}
  _G.__pnpTricksterMeasurements = observer
end
observer.expires = Time.time + 20

local objectKeys = {GUID = true, Name = true, Nickname = true, Transform = true, CardID = true,
  CustomMesh = true, CustomImage = true, CustomDeck = true, ChildObjects = true, ContainedObjects = true, States = true}
local function projectData(value, depth)
  if type(value) ~= "table" then return value end
  if depth > 24 then return nil end
  local result = {}
  for key, item in pairs(value) do
    -- Strip scripts, notes and descriptions from geometry snapshots.
    local objectData = value.GUID ~= nil or value.Transform ~= nil
    if (not objectData or objectKeys[key]) and key ~= "LuaScript" and key ~= "LuaScriptState" and key ~= "XmlUI" and key ~= "GMNotes" and key ~= "Description" then
      if objectData and key == "Transform" then
        result[key] = {scaleX = item.scaleX, scaleY = item.scaleY, scaleZ = item.scaleZ}
      elseif objectData and key == "CustomDeck" and value.CardID then
        local id = math.floor(value.CardID / 100)
        local deck = item[tostring(id)] or item[id]
        if deck then result[key] = {[tostring(id)] = projectData(deck, depth + 1)} end
      else result[key] = type(item) == "table" and projectData(item, depth + 1) or item end
    end
  end
  return result
end

local function snapshot()
  local result = {objects = {}, contained = {}, errors = {}, runtimeObjects = {}}
  local function inventory(data, parent, depth)
    if depth > 24 then return end
    for _, child in ipairs(data.ContainedObjects or {}) do
      table.insert(result.contained, {guid = child.GUID or "", name = child.Nickname or child.Name or "", containerGuid = parent})
      inventory(child, child.GUID or parent, depth + 1)
    end
  end
  for _, obj in ipairs(getAllObjects()) do
    local guid = ""
    local ok, err = pcall(function()
      guid = obj.getGUID()
      local data = obj.getData()
      table.insert(result.runtimeObjects, projectData(data, 0))
      inventory(data, guid, 0)
      -- Wait for mesh creation/import, not merely the spawn event.
      if obj.spawning or obj.loading_custom then
        table.insert(result.errors, {guid = guid, reason = "loading"})
        return
      end
      local image = data.CustomImage
      local function capture(kind, url, columns, rows)
        if not url or url == "" then return end
        local size = obj.getVisualBoundsNormalized().size
        local scale = obj.getScale()
        if size.x < 0 or size.y < 0 or size.z < 0 or size.x + size.y + size.z <= 0 then
          table.insert(result.errors, {guid = guid, reason = "empty_bounds"})
          return
        end
        local attachedObjects = {}
        for _, child in ipairs(data.ChildObjects or {}) do
          table.insert(attachedObjects, {guid = child.GUID or "", name = child.Nickname or child.Name or child.GUID or "", sourceName = child.Name})
        end
        local item = {
          kind = kind, guid = guid, name = obj.getName(), imageUrl = url, columns = columns, rows = rows,
          attachedObjects = attachedObjects,
          container = data.Name == "Custom_Model_Bag", quantity = obj.getQuantity(), attachments = #obj.getAttachments(),
          scale = {x = scale.x, y = scale.y, z = scale.z}, size = {x = size.x, y = size.y, z = size.z}
        }
        if image and image.CustomToken then
          item.thickness = image.CustomToken.Thickness
          item.standUp = image.CustomToken.StandUp == true
          item.mergeDistance = image.CustomToken.MergeDistancePixels
          item.secondaryUrl = image.ImageSecondaryURL or ""
          item.renderers = #obj.getComponentsInChildren("MeshRenderer")
        end
        table.insert(result.objects, item)
      end
      if image and image.CustomToken then capture(nil, image.ImageURL)
      elseif obj.type == "Card" and data.CardID and data.CustomDeck then
        local deckId = math.floor(data.CardID / 100)
        local deck = data.CustomDeck[tostring(deckId)] or data.CustomDeck[deckId]
        if deck then
          capture("card", deck.FaceURL, deck.NumWidth, deck.NumHeight)
          capture("card", deck.BackURL, deck.UniqueBack and deck.NumWidth or 1, deck.UniqueBack and deck.NumHeight or 1)
        end
      elseif data.CustomMesh then capture("mesh", data.CustomMesh.MeshURL)
      elseif image then capture("image", image.ImageURL)
      end
    end)
    if not ok then table.insert(result.errors, {guid = guid, reason = "read_failed", detail = tostring(err)}) end
  end
  return result
end

observer.capture = snapshot
local function remember(result)
  for _, item in ipairs(result.objects) do
    -- Retain the last observation of each object/face, including a card which
    -- enters a bag before the next browser request. Bound memory explicitly.
    local key = item.guid .. ":" .. (item.kind or "token") .. ":" .. item.imageUrl
    observer.history[key] = item
  end
  local count = 0
  for key, _ in pairs(observer.history) do
    count = count + 1
    if count > 4096 then observer.history[key] = nil end
  end
end

if not observer.started then
  observer.started = true
  function observer.stop()
    if observer.timer then Wait.stop(observer.timer) end
    if observer.debounce then Wait.stop(observer.debounce) end
    if observer.retry then Wait.stop(observer.retry) end
    for name, handler in pairs(observer.handlers) do
      if _G[name] == handler.wrapper then _G[name] = handler.previous end
    end
    if _G.__pnpTricksterMeasurements == observer then _G.__pnpTricksterMeasurements = nil end
  end
  local function update()
    if Time.time > observer.expires then observer.stop(); return end
    local ok, result = pcall(observer.capture)
    if ok then remember(result); observer.latest = result; observer.latestAt = Time.time end
  end
  local function changed(name, ...)
    if Time.time > observer.expires then observer.stop(); return end
    observer.events[name] = (observer.events[name] or 0) + 1
    -- Capture before destruction/container entry as well as after settling.
    if name == "onObjectDestroy" or name == "onObjectEnterContainer" then update() end
    if not observer.debounce then
      observer.debounce = Wait.time(function() observer.debounce = nil; update() end, 0.2)
    end
    if observer.retry then Wait.stop(observer.retry) end
    observer.retry = Wait.time(function() observer.retry = nil; update() end, 1)
  end
  for _, name in ipairs(__EVENT_NAMES__) do
    local previous = _G[name]
    local wrapper = function(...)
      pcall(changed, name, ...)
      -- Preserve arguments, return values and errors of the mod's handler.
      if previous then return previous(...) end
    end
    observer.handlers[name] = {previous = previous, wrapper = wrapper}
    _G[name] = wrapper
  end
  -- Covers script/gizmo scale, attach/detach and geometry reloads: TTS has no
  -- universal event for every transform or renderer change.
  observer.timer = Wait.time(update, 2, -1)
end

local result = observer.latest and Time.time - observer.latestAt < 1 and observer.latest or snapshot()
result.source = "pnp-trickster-tts-bounds-v1"
result.requestId = requestId
result.observed = {}
for _, item in pairs(observer.history) do table.insert(result.observed, item) end
result.events = observer.events
if boundsRefreshed > 0 then result.events.boundsRefreshed = boundsRefreshed end
for _, err in ipairs(boundsRefreshErrors) do table.insert(result.errors, err) end
observer.history = {}
observer.events = {}
sendExternalMessage({payload = JSON.encode(result)})
