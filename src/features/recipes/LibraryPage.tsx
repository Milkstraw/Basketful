// Spec 4.1 / screen 2: the recipe library at /recipes. The browsing block is
// LibraryBrowser, shared with the add-to-a-day screen; this page adds the top
// bar (search toggle, add recipe) and makes each card a link to the recipe.
import { ClipboardPaste, FileText, Link2, PenLine, Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { TopBar } from '@/app/AppShell';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { NotificationsCard } from '@/features/notifications/NotificationsCard';
import { LibraryBrowser, RecipeLinkCard, useLibraryView } from './LibraryBrowser';

export function LibraryPage() {
  const { state, update } = useLibraryView();
  const [searchOpen, setSearchOpen] = useState(!!state.q);

  return (
    <>
      <TopBar
        actions={
          <>
            <Button
              variant="surface"
              size="circle"
              aria-label="Search"
              aria-pressed={searchOpen}
              onClick={() => {
                if (searchOpen && state.q) update({ q: '' }, true);
                setSearchOpen(!searchOpen);
              }}
            >
              {searchOpen ? <X /> : <Search />}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="olive" size="circle" aria-label="Add recipe">
                  <Plus />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link to="/recipes/import">
                    <Link2 /> From a link
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/recipes/import/paste">
                    <ClipboardPaste /> Paste text
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/recipes/import/pdf">
                    <FileText /> Upload a PDF
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/recipes/new">
                    <PenLine /> By hand
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <NotificationsCard />
      <LibraryBrowser
        searchOpen={searchOpen}
        renderCard={(recipe, thumb) => <RecipeLinkCard recipe={recipe} thumb={thumb} />}
      />
    </>
  );
}
