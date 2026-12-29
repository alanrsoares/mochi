These names are always there. You do not import them.

The subject of a function is its last argument, so each one works in a [pipe](pipes): `items |> map(f)` is `map(f, items)`. A small letter in a type, such as `a`, stands for any type.

## Numbers

```prelude
add Adds two numbers. The operator is `+`.
sub The first number minus the second. In a pipe, `10 |> sub(1)` is `1 - 10`.
mul Multiplies two numbers.
div The first number divided by the second.
mod The remainder, with the sign of the divisor. `mod(-1, 3)` is `2`. The operator is `%`.
pow The first number to the power of the second.
min The smaller of two numbers.
max The larger of two numbers.
abs The distance from zero.
sign `-1`, `0` or `1`.
negate Changes the sign.
floor Rounds down.
ceil Rounds up.
round Rounds to the nearest whole number. `2.5` goes to `3`.
square A number times itself.
sqrt The square root.
hypot The length of the long side of a right triangle.
sin The sine of an angle in radians.
cos The cosine of an angle in radians.
atan The angle of a point in radians. `atan(y, x)` takes `y` first.
exp The number e to the power of the number.
pi 3.14159…
lt True if the first number is less than the second.
lte True if the first number is less than or equal to the second.
gt True if the first number is greater than the second.
gte True if the first number is greater than or equal to the second.
```

## Conditions

```prelude
not The opposite. The operator is `!`.
and True if both are true. It computes both sides; the operator `&&` can skip the second.
or True if one is true. It computes both sides; the operator `||` can skip the second.
```

## Any type

```prelude
eq True if two values have the same content. The operator is `==`.
compare `-1`, `0` or `1`, for the order of two values of the same type.
show The value as text, as you write it in Mochi.
concat Joins two strings, two arrays or two lists. The operator is `++`.
identity Gives back its argument.
always A function that always gives the first argument.
compose `compose(g, f)` runs `f`, then `g`. The operator `>>` has the opposite order.
ignore Drops a result and gives `()`.
```

## Array

`map`, `filter`, `reduce` and `length` are the same functions as in `Array`.

```prelude
map Calls the function for each item, and collects the results.
filter Keeps the items for which the function gives true.
reduce Combines the items into one value, from left to right. The second argument is the start.
length The number of items.
Array.map Calls the function for each item, and collects the results.
Array.mapIndexed Calls the function for each item and its position, and collects the results. The first position is 0.
Array.filter Keeps the items for which the function gives true.
Array.reduce Combines the items into one value, from left to right. The second argument is the start.
Array.flatMap Calls the function for each item, and joins the arrays that it gives.
Array.forEach Calls the function for each item, for its effect.
Array.length The number of items.
Array.get The item at a position. The first position is 0.
Array.head The first item.
Array.tail All items but the first.
Array.take The first items, up to a number.
Array.drop The items after the first ones.
Array.find The first item for which the function gives true.
Array.findIndex The position of the first item for which the function gives true.
Array.some True if the function gives true for one item or more.
Array.every True if the function gives true for all items. An empty array gives true.
Array.contains True if an item is equal to the value.
Array.append Adds an item at the end.
Array.prepend Adds an item at the start.
Array.concat Joins two arrays.
Array.reverse The items in the opposite order.
Array.sort The items from small to large.
Array.sortBy The items in the order of the value that the function gives.
Array.dedupe Removes items that are equal to an earlier one.
Array.dedupeBy Removes items for which the function gives a value that it gave before.
Array.max The largest item.
Array.min The smallest item.
Array.maxBy The item for which the function gives the largest value.
Array.minBy The item for which the function gives the smallest value.
Array.range The numbers from the first to the one before the second.
```

## Text

```prelude
Str.length The number of UTF-16 units. An emoji has two or more.
Str.concat Joins two strings.
Str.toUpper Capital letters.
Str.toLower Small letters.
capitalize Makes the first letter a capital.
Str.trim Removes the space at both ends.
Str.split Cuts at each separator. The separator is the first argument.
Str.join Joins an array of strings with a separator.
Str.chars The characters. An emoji can be one item.
Str.contains True if the second string contains the first.
Str.startsWith True if the second string starts with the first.
Str.endsWith True if the second string ends with the first.
Str.replace Replaces each occurrence. The order is: what to find, the new text, the subject.
Str.slice The part from one position to the one before another.
Str.get The character at a position.
Str.codeAt The code of the character at a position.
Str.fromCode The character with a code.
Str.toNumber Reads a number. Text that is not a number gives `None`, and empty text gives `Some(0)`.
```

## Regex

A pattern has the syntax of JavaScript. In a string, write each `\` two times: `Regex.make("\\d+", "")`. The second argument has the flags, such as `"i"`.

A match is a record: `text`, `index` and `groups`. A group is an `Option`, because it can take no part in the match.

```prelude
Regex.make Makes a regular expression. A wrong pattern stops the program, so use it for a pattern that you write.
Regex.parse The same, as a `Result`. Use it for a pattern that a user writes.
Regex.test True if the text has a match.
Regex.find The first match, if there is one.
Regex.findAll All the matches.
Regex.replace Puts a text in the place of each match.
Regex.replaceWith The same, with a function that gives the text for a match.
```

## Option

See [Option and Result](option-and-result).

```prelude
Option.map Changes the value, if there is one.
Option.flatMap The same, with a function that gives an `Option`.
Option.unwrapOr The value, or the first argument if there is none.
Option.mapOr Changes the value, or gives the first argument if there is none.
Option.orElse The second option if it has a value, or else the first argument.
Option.exists True if there is a value and the function gives true for it.
Option.contains True if there is a value and it is equal to the first argument.
Option.isSome True if there is a value.
Option.isNone True if there is no value.
```

## Result

```prelude
Result.map Changes the value of an `Ok`.
Result.mapErr Changes the error of an `Err`.
Result.flatMap Does the next step after an `Ok`, with a function that gives a `Result`.
Result.unwrapOr The value, or the first argument if there is an error.
Result.isOk True for an `Ok`.
Result.isErr True for an `Err`.
```

## Task

See [Task](task).

```prelude
Task.of A task that succeeds with a value.
Task.fail A task that fails with an error.
Task.fromResult A task that ends with a result that you have.
Task.fromPromise Takes a function that gives a JavaScript promise, and fails when the promise does.
Task.delay Waits for a number of milliseconds, then succeeds with a value.
Task.map Changes the value.
Task.mapErr Changes the error.
Task.andThen Runs the next task with the value.
Task.recover Runs another task with the error.
Task.match Takes a function for each outcome, and cannot fail.
Task.all Runs the tasks at the same time. It fails at the first error.
Task.traverse Runs one task for each item at the same time.
Task.race Ends as the first task that ends, with success or with failure.
Task.run Starts the task, and gives a promise for JavaScript.
Task.runWith Starts the task with a signal that can stop it.
```

## Set

```prelude
Set.empty A set with no items.
Set.fromArray A set of the items, each one time.
Set.toArray The items, in the order in which they came in.
Set.has True if the item is in the set.
Set.add A set that also has the item.
Set.delete A set that does not have the item.
Set.size The number of items.
Set.union The items that are in one of the two sets.
Set.intersect The items that are in both sets.
Set.diff The items of the first set that are not in the second.
```

## Map

Keys are compared by their contents. The key can have any type except a lazy list: use `toArray` first.

```prelude
Map.empty A map with no entries.
Map.fromEntries A map from an array of pairs.
Map.get The value of a key.
Map.getOr The value of a key, or the first argument if the key is not there.
Map.has True if the key is there.
Map.set A map that also has the key and the value.
Map.delete A map that does not have the key.
Map.size The number of entries.
Map.keys The keys.
Map.values The values.
Map.entries The entries, as pairs.
```

## Dict

The key is a string. In JavaScript, a `Dict` is a plain object.

```prelude
Dict.empty A dictionary with no entries.
Dict.fromEntries A dictionary from an array of pairs.
Dict.get The value of a key.
Dict.getOr The value of a key, or the first argument if the key is not there.
Dict.has True if the key is there.
Dict.set A dictionary that also has the key and the value.
Dict.remove A dictionary that does not have the key.
Dict.size The number of entries.
Dict.keys The keys.
Dict.values The values.
Dict.entries The entries, as pairs.
Dict.map Changes each value.
```

## Lazy lists

A `List` computes its items when you read them, so it can have no end. See [Collections](collections).

```prelude
range The numbers from the first to the one before the second.
iterate Starts with a value, and gets each next item from the function. It has no end.
repeat The same value again and again. It has no end.
take The first items, up to a number.
takeWhile The items before the first one for which the function gives false.
drop The items after the first ones.
toArray Computes all the items. Do not use it on a list with no end.
fromArray A list of the items of an array.
List.empty A list with no items.
List.map Changes each item.
List.filter Keeps the items for which the function gives true.
List.flatMap Calls the function for each item, and joins the lists that it gives.
List.concat Joins two lists.
List.head The first item.
```
