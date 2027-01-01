# From gifts to money

A city begins without money changing hands, and passes to wages, prices and taxes once, all at once. Rule: `urbanicompta-rs/urbanicompta-core/src/gift.rs`.

## Three stages

| Stage | From | What is true |
| --- | --- | --- |
| **gift** | the first day | nothing has a price, nobody is paid, no tax, no rent, no founding capital, a stock is worth 0; every building's account stays at 0 |
| **agreed** | the day a resident first holds a post (or lives in a real house) | the same; the player reads the dépêche `money-agreed` |
| **money** | the 1st of the next month | wages, prices, rents, taxes (when a founder collects them), capital of the companies |

The stage is read from two informative lines of the journal, `info_money_agreed` and `info_money_started` (`gift.rs`, `MoneyStagePolicy.js`), and stored nowhere else: it goes and is saved with the game.

In the gift stage only what comes **from outside** costs the Treasury something: an explorer's journey, a craftsman called for the upkeep nobody here can do, those who gather when the player shares
the treasure. The upkeep is free as far as the workers of a construction yard can do it. Trade with other cities waits for money.

## Why

- **The founders' accounts were false.** Six people who work for nothing paid rents and bought goods priced on wages nobody received: their buildings showed results that meant nothing.
- **An event, not a choice.** The newcomers ask, the founders accept on two conditions (goods are sold, taxes can be levied). The player witnesses it: he can neither refuse nor put it off.
  Otherwise a city could be run on unpaid work for ever.
- **One switch for the whole city.** A granary that gives next to a market that sells would be unfair competition, and no price could be read. So nothing passes alone.
- **On the 1st of a month**, because the accounts are settled by the month: no month is half given and half sold.
- **The founders keep working for nothing**, each in his own trade, so six posts at most. What they make is sold like the rest. In return the city pays their meals, as it pays their water and their firewood.

## The day money starts

1. What each company holds was made for nothing: it becomes its first capital (`od_stock_given_merchandise`, `_production`, `_material`: the stock against 101), and the city pays that much less.
2. The city founds the companies in the order of the player's priorities (`founding.rs`), each all or nothing. This is done every day, so a company built later is founded at once.
3. A company the Treasury cannot fund yet **waits** (`waitsForCapital` on its row): it hires no resident, but a founder of its trade may hold a post there. The player is told when a month opens (`state-unpaid`).
4. Prices are built on what is bought from that day on: a delivery that was given is no cost of 0 € in an average.

## On screen

- **Travail**: a card of work done for nothing and a card of paid work have two different backgrounds, and each says "par don" or its pay.
- **Taxes, Prix, Salaires**: the rates can be set early; a notice says they are not in force.

The starter city (`urbanicompta-tour-107`) has gone past it: its journal opens with `info_money_started`.
