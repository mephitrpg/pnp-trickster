-- Explicit one-shot refresh. A late-loading attachment can leave its parent's
-- normalized renderer bounds cached at the prefab's dimensions. TTS exposes no
-- read-only invalidation API; refresh through the public scale API and restore
-- the original state synchronously, before the next physics frame.
for _, obj in ipairs(getAllObjects()) do
  local guid = ""
  local ok, err = pcall(function()
    guid = obj.getGUID()
    if not boundsRefreshGuids[guid] then return end
    boundsRefreshSeen[guid] = true
    local data = obj.getData()
    if not data.ChildObjects or #data.ChildObjects == 0 then return end
    if not data.CustomMesh and not (data.CustomImage and data.CustomImage.CustomToken) then return end
    if obj.spawning or obj.loading_custom then error("Object still loading") end
    if data.States and next(data.States) then error("Alternate states cannot be refreshed without changing their saved scales") end
    if obj.held_by_color or obj.isSmoothMoving() then error("Object is being moved") end

    local scale = obj.getScale()
    local body = obj.getComponent("Rigidbody")
    local mass = body and body.get("mass")
    local changed, changeError = pcall(function()
      obj.setScale({x = scale.x * 1.001, y = scale.y, z = scale.z})
    end)
    -- Restore even if the first setter failed. Use the public object API:
    -- TTS does not permit Component.set on the root Transform.
    local restored, restoreError = pcall(function()
      obj.setScale(scale)
    end)
    local restoredMass, massError = pcall(function()
      if body and mass and body.get("mass") ~= mass then
        assert(body.set("mass", mass) ~= false, "Could not restore mass")
      end
    end)
    assert(restored, tostring(restoreError))
    assert(restoredMass, tostring(massError))
    assert(changed, tostring(changeError))
    boundsRefreshed = boundsRefreshed + 1
  end)
  if not ok then table.insert(boundsRefreshErrors, {guid = guid, reason = "bounds_refresh_failed", detail = tostring(err)}) end
end
for guid, _ in pairs(boundsRefreshGuids) do
  if not boundsRefreshSeen[guid] then table.insert(boundsRefreshErrors, {guid = guid, reason = "bounds_refresh_failed", detail = "Object is unavailable or inside a container"}) end
end
