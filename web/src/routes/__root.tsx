import * as React from 'react'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
} from '@ui-sdk/react/toast'
import { XIcon } from 'lucide-react'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1, viewport-fit=cover',
      },
      {
        name: 'theme-color',
        content: '#090a0d',
      },
      {
        title: 'Customer Discovery CRM — Global-Day-0 Validation Engine',
      },
    ],
    links: [
      {
        rel: 'icon',
        type: 'image/svg+xml',
        href: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='4' fill='%23090a0d' stroke='%23f59e0b' stroke-width='2'/%3E%3Ctext x='16' y='21' text-anchor='middle' font-family='monospace' font-size='13' font-weight='700' fill='%23f59e0b'%3ECD%3C/text%3E%3C/svg%3E",
      },
      {
        rel: 'stylesheet',
        href: appCss,
      },
    ],
  }),
  component: RootLayout,
  shellComponent: RootDocument,
})

function RootLayout() {
  return (
    <>
      <Outlet />
      <ToastRegion side="bottom" align="end" maxVisible={3}>
        {() => (
          <Toast className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <ToastTitle className="text-xs font-semibold text-foreground" />
              <ToastDescription className="text-xs text-muted-foreground" />
            </div>
            <ToastClose
              aria-label="Dismiss notification"
              className="mt-0.5 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[2px] text-muted-foreground hover:bg-[#232936] hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </ToastClose>
          </Toast>
        )}
      </ToastRegion>
    </>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="dark">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  )
}
