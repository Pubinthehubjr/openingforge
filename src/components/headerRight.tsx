import React from 'react';

/**
 * Options that put something at the right of a page's top bar. From iOS 26, the system draws a glass bubble behind
 * anything there, which looks wrong around a plain icon, so it is turned off.
 */
export function headerRight(element: React.ReactElement) {
  return {
    headerRight: () => element,
    // On iPhone, this takes the place of the one above.
    unstable_headerRightItems: () => [{ type: 'custom' as const, element, hidesSharedBackground: true }],
  };
}
