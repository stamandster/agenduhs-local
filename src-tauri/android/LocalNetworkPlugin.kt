package com.agenduhs.local

import android.app.Activity
import android.content.pm.PackageManager
import android.os.Build
import app.tauri.annotation.Command
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

private const val localNetwork = "android.permission.ACCESS_LOCAL_NETWORK"

@TauriPlugin(permissions = [Permission(strings = [localNetwork], alias = "localNetwork")])
class LocalNetworkPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun requestLocalNetwork(invoke: Invoke) {
    if (Build.VERSION.SDK_INT < 37 || activity.checkSelfPermission(localNetwork) == PackageManager.PERMISSION_GRANTED) {
      invoke.resolveObject(true)
      return
    }
    requestPermissionForAlias("localNetwork", invoke, "localNetworkResult")
  }

  @PermissionCallback
  fun localNetworkResult(invoke: Invoke) {
    invoke.resolveObject(activity.checkSelfPermission(localNetwork) == PackageManager.PERMISSION_GRANTED)
  }
}
