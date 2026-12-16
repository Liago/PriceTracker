import { useCallback, useState } from 'react'
import { Outlet, useMatch } from 'react-router-dom'
import Header from './Header'
import AddProductModal from './AddProductModal'
import { addProduct } from '../lib/api'
import { cn } from '../lib/utils'

export interface LayoutContext {
  refreshTrigger: number
  openAddProduct: () => void
  /** Aggiunge un prodotto dal link e aggiorna le pagine che leggono i prodotti. */
  addProduct: (url: string) => Promise<void>
}

export default function Layout() {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [refreshTrigger, setRefreshTrigger] = useState(0) // Contatore: ogni aggiunta fa ricaricare le pagine
  // La dashboard è una tabella con il dettaglio accanto: le serve più larghezza.
  // Lì l'aggiunta è il campo in cima alla pagina, quindi la barra non la ripete.
  const isDashboard = useMatch('/') !== null

  const handleAddProduct = useCallback(async (url: string) => {
    // La scrittura avviene sul server: il client non tocca piu' products.
    // E' il server a decidere se il prezzo letto e' affidabile abbastanza da
    // avviare una storia prezzi.
    await addProduct({ url })
    setRefreshTrigger((prev) => prev + 1)
  }, [])

  const context: LayoutContext = {
    refreshTrigger,
    openAddProduct: () => setIsAddModalOpen(true),
    addProduct: handleAddProduct,
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header wide={isDashboard} onAddProduct={isDashboard ? undefined : () => setIsAddModalOpen(true)} />

      <main className={cn('mx-auto w-full px-4 pt-6 pb-16 sm:px-6', isDashboard ? 'max-w-[1400px]' : 'max-w-6xl')}>
        <Outlet context={context} />
      </main>

      <AddProductModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAdd={handleAddProduct}
      />
    </div>
  )
}
