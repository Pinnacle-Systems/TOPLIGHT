export const filterAllowedCards = (cards, allowedPages, isAdmin) => {
    const hasSelectedPages = Array.isArray(allowedPages) && allowedPages.some(page =>
        page.isdefault === 1 ||
        page.isdefault === true ||
        page.isdefault === '1' ||
        page.isdefault === 'true'
    );

    // Keep the existing admin fallback when no pages have been assigned.
    if ((isAdmin === 1 || isAdmin === true) && !hasSelectedPages) return cards;
    
    if (!allowedPages || !Array.isArray(allowedPages)) return [];
    
    // Determine which actions are allowed based on the user's role/pages
    const allowedActions = new Set(
        allowedPages
            .filter(page =>
                page.isdefault === 1 ||
                page.isdefault === true ||
                page.isdefault === '1' ||
                page.isdefault === 'true'
            )
            .map(page => page.link)
    );
    
    // Filter the home cards
    return cards.filter(card => allowedActions.has(card.action));
};
