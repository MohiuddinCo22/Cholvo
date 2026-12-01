import { Capacitor, registerPlugin } from '@capacitor/core';

// "CholvoDiag" is a small Android plugin (android-src/.../CholvoDiagPlugin.java). It only exists inside the installed app.
export const isNative = Capacitor.isNativePlatform();
export const Diag = isNative ? registerPlugin('CholvoDiag') : null;
