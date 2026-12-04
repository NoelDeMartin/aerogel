import { stringMatchAll, tap } from '@noeldemartin/utils';
import DOMPurify from 'dompurify';
import { Renderer, marked } from 'marked';
import type { Token, Tokens } from 'marked';
import { h } from 'vue';
import type { VNode } from 'vue';

const SLOT_PLACEHOLDER_REGEX = /\[\[([^[\]\s]+)\]\]/g;
const HAS_SLOT_PLACEHOLDER_REGEX = /\[\[[^[\]\s]+\]\]/;
const SINGLE_SLOT_PLACEHOLDER_REGEX = /^\[\[([^[\]\s]+)\]\]$/;
const SKIP_SLOT_TAGS = new Set(['CODE', 'PRE']);

let router: MarkdownRouter | null = null;

function makeRenderer(): Renderer {
    return tap(new Renderer(), (renderer) => {
        renderer.link = function (link) {
            const defaultLink = Renderer.prototype.link.apply(this, [link]);

            if (!link.href.startsWith('#')) {
                return defaultLink.replace('<a', '<a target="_blank"');
            }

            return defaultLink;
        };
    });
}

function renderActionLinks(html: string): string {
    const matches = stringMatchAll<3>(html, /<a[^>]*href="#action:([^"]+)"[^>]*>([^<]+)<\/a>/g);

    for (const [link, action, text] of matches) {
        html = html.replace(link, `<button type="button" data-markdown-action="${action}">${text}</button>`);
    }

    return html;
}

function renderRouteLinks(html: string): string {
    const matches = stringMatchAll<3>(html, /<a[^>]*href="#route:([^"]+)"[^>]*>([^<]+)<\/a>/g);

    for (const [link, route, text] of matches) {
        const url = router?.resolve(route) ?? route;

        html = html.replace(link, `<a data-markdown-route="${route}" href="${url}">${text}</a>`);
    }

    return html;
}

function renderBlockTokensAsText(tokens: Token[], separator: string = '\n\n'): string {
    return tokens
        .map(renderTokenAsText)
        .filter((text) => text.length > 0)
        .join(separator);
}

function renderInlineTokensAsText(tokens: Token[]): string {
    return tokens.map(renderTokenAsText).join('');
}

function renderListAsText(list: Tokens.List): string {
    const start = typeof list.start === 'number' ? list.start : 1;

    return list.items
        .map((item, index) => {
            const bullet = list.ordered ? `${start + index}.` : '•';

            return `${bullet} ${renderBlockTokensAsText(item.tokens, '\n')}`;
        })
        .join('\n');
}

function renderTableAsText(table: Tokens.Table): string {
    return [table.header, ...table.rows]
        .map((cells) => cells.map((cell) => renderInlineTokensAsText(cell.tokens)).join(' | '))
        .join('\n');
}

function renderTokenAsText(token: Token): string {
    switch (token.type) {
        case 'space':
        case 'hr':
        case 'def':
        case 'html':
        case 'image':
            return '';
        case 'br':
            return '\n';
        case 'list':
            return renderListAsText(token as Tokens.List);
        case 'table':
            return renderTableAsText(token as Tokens.Table);
        case 'blockquote':
            return renderBlockTokensAsText(token.tokens ?? []);
    }

    if ('tokens' in token && token.tokens) {
        return renderInlineTokensAsText(token.tokens);
    }

    return 'text' in token && typeof token.text === 'string' ? token.text : '';
}

function getNamedSlot(slots: MarkdownSlots, name?: string): MarkdownSlotRenderer | undefined {
    return name && name !== 'default' && Object.hasOwn(slots, name) ? slots[name] : undefined;
}

function getStandaloneSlot(element: Element, slots: MarkdownSlots): MarkdownSlotRenderer | undefined {
    if (element.tagName !== 'P' || element.childNodes.length !== 1 || element.firstChild?.nodeType !== Node.TEXT_NODE) {
        return undefined;
    }

    const match = element.firstChild.textContent?.trim().match(SINGLE_SLOT_PLACEHOLDER_REGEX);

    return getNamedSlot(slots, match?.[1]);
}

function renderTextWithSlots(content: string, slots: MarkdownSlots): Array<VNode | string> {
    const nodes: Array<VNode | string> = [];
    let lastIndex = 0;

    for (const match of content.matchAll(SLOT_PLACEHOLDER_REGEX)) {
        const slot = getNamedSlot(slots, match[1]);

        if (!slot) {
            continue;
        }

        if (match.index > lastIndex) {
            nodes.push(content.slice(lastIndex, match.index));
        }

        nodes.push(...slot());
        lastIndex = match.index + match[0].length;
    }

    if (lastIndex < content.length) {
        nodes.push(content.slice(lastIndex));
    }

    return nodes;
}

function renderDomNode(node: ChildNode, slots: MarkdownSlots, skipSlots: boolean = false): Array<VNode | string> {
    if (node.nodeType === Node.TEXT_NODE) {
        const content = node.textContent ?? '';

        return skipSlots ? [content] : renderTextWithSlots(content, slots);
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
        return [];
    }

    const element = node as Element;
    const standaloneSlot = skipSlots ? undefined : getStandaloneSlot(element, slots);

    if (standaloneSlot) {
        return standaloneSlot();
    }

    const tag = element.tagName.toLowerCase();
    const props = Object.fromEntries(Array.from(element.attributes, (attr) => [attr.name, attr.value]));

    if (element.childNodes.length === 0) {
        return [h(tag, props)];
    }

    const skipChildSlots = skipSlots || SKIP_SLOT_TAGS.has(element.tagName);
    const children = Array.from(element.childNodes).flatMap((child) => renderDomNode(child, slots, skipChildSlots));

    return [h(tag, props, children)];
}

export type MarkdownSlotRenderer = () => VNode[];
export type MarkdownSlots = Record<string, MarkdownSlotRenderer | undefined>;

export interface MarkdownRouter {
    resolve(route: string): string;
    visit(route: string): Promise<void>;
}

export function getMarkdownRouter(): MarkdownRouter | null {
    return router;
}

export function setMarkdownRouter(markdownRouter: MarkdownRouter): void {
    router = markdownRouter;
}

export function renderMarkdown(markdown: string): string {
    let html = marked(markdown, { renderer: makeRenderer(), async: false });

    html = safeHtml(html);
    html = renderActionLinks(html);
    html = renderRouteLinks(html);

    return html;
}

export function renderMarkdownAsText(markdown: string, options: { maxLength?: number } = {}): string {
    const text = renderBlockTokensAsText(marked.lexer(markdown)).trim();

    if (!options.maxLength) {
        return text;
    }

    const characters = Array.from(text);

    if (characters.length > options.maxLength) {
        return `${characters.slice(0, options.maxLength).join('').trimEnd()}…`;
    }

    return text;
}

export function hasMarkdownSlots(html: string): boolean {
    return HAS_SLOT_PLACEHOLDER_REGEX.test(html);
}

export function parseMarkdownHtml(html: string): DocumentFragment {
    const template = document.createElement('template');

    template.innerHTML = html;

    return template.content;
}

export function renderMarkdownSlots(html: string | DocumentFragment, slots: MarkdownSlots): Array<VNode | string> {
    const fragment = typeof html === 'string' ? parseMarkdownHtml(html) : html;

    return Array.from(fragment.childNodes).flatMap((child) => renderDomNode(child, slots));
}

export function safeHtml(html: string): string {
    return DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
}
