"""Reading the shop's product list: what each row means, and what the shop is told when a row is wrong."""

from decimal import Decimal

import pytest

from app.modules.catalog.product_import.cells import MAX_DESCRIPTION, MAX_GROUP_NAME
from app.modules.catalog.product_import.sheet import MAX_ROWS, ProductSheet, read_sheet

HEADER = "name,category,size,colour,price,stock"


def _read(*rows: str, header: str = HEADER) -> ProductSheet:
    return read_sheet("\n".join((header, *rows)))


def _problems(sheet: ProductSheet) -> list[tuple[int, str]]:
    return [(problem.row, problem.message) for problem in sheet.errors]


def _variants(sheet: ProductSheet) -> list[tuple[str, str, Decimal, int]]:
    [product] = sheet.products
    return [(v.size, v.color, v.price, v.stock) for v in product.variants]


# --- Rows and products ---
def test_rows_with_the_same_name_are_one_product() -> None:
    sheet = _read(
        "Soft Bra,Padded Bra,34B,Black,650,5",
        " soft  bra ,,36B,Black,690,2",
        "Silk Nighty,Nightwear,,,1200,3",
    )

    assert sheet.errors == ()
    assert [(p.row, p.name, p.category) for p in sheet.products] == [
        (2, "Soft Bra", "Padded Bra"), (4, "Silk Nighty", "Nightwear"),
    ]
    assert [(v.row, v.size, v.price, v.stock) for v in sheet.products[0].variants] == [
        (2, "34B", Decimal("650"), 5), (3, "36B", Decimal("690"), 2),
    ]


def test_a_row_can_list_several_sizes_and_colours() -> None:
    sheet = _read('Soft Bra,Padded Bra,"34B, 36B",Black; Nude,650,5')

    assert _variants(sheet) == [
        ("34B", "Black", Decimal("650"), 5), ("34B", "Nude", Decimal("650"), 5),
        ("36B", "Black", Decimal("650"), 5), ("36B", "Nude", Decimal("650"), 5),
    ]


def test_a_value_listed_twice_counts_once_and_keeps_its_place() -> None:
    sheet = _read('Soft Bra,Padded Bra,"36B, 34B, 36b, 32B",Black,650,5')

    assert [size for size, _, _, _ in _variants(sheet)] == ["36B", "34B", "32B"]


def test_a_product_without_sizes_and_colours_has_one_variant() -> None:
    assert _variants(_read("Hair Band,Accessories,,,150,0")) == [("", "", Decimal("150"), 0)]


def test_details_can_be_in_any_row_of_the_product() -> None:
    header = "name,name_bn,category,brand,description,size,price,old_price,cost_price,stock,sku,photos"
    sheet = _read(
        'Soft Bra,,Padded Bra,,,34B,650,800,300,5,MY-34,"front.jpg, back.jpg"',
        'Soft Bra,সফট ব্রা,,Own Label,"Soft band.\nLight cups.",36B,650,,,2,,side.jpg',
        header=header,
    )

    [product] = sheet.products
    assert (product.name_bn, product.brand, product.description) == (
        "সফট ব্রা", "Own Label", "Soft band.\nLight cups.",
    )
    assert [photo.name for photo in product.photos] == ["front.jpg", "back.jpg", "side.jpg"]
    first, second = product.variants
    assert (first.old_price, first.cost_price, first.sku) == (Decimal("800"), Decimal("300"), "MY-34")
    assert (second.old_price, second.cost_price, second.sku) == (None, Decimal("0"), "")


def test_photos_in_a_row_with_one_colour_belong_to_that_colour() -> None:
    header = "name,category,colour,price,stock,photos"
    sheet = _read(
        "Soft Bra,Padded Bra,Black,650,5,black.jpg; both.jpg",
        "Soft Bra,,Nude,650,5,nude.jpg; both.jpg",
        'Lace Bra,Padded Bra,"Red, Wine",650,5,lace.jpg',
        header=header,
    )

    photos = [[(photo.name, photo.color) for photo in product.photos] for product in sheet.products]
    assert photos == [[("black.jpg", "Black"), ("both.jpg", ""), ("nude.jpg", "Nude")], [("lace.jpg", "")]]


# --- How spreadsheets save the file ---
@pytest.mark.parametrize("separator", [",", ";", "\t"])
def test_reads_the_separators_that_spreadsheets_use(separator: str) -> None:
    text = "\n".join(line.replace(",", separator) for line in (HEADER, "Soft Bra,Padded Bra,34B,Black,650,5"))

    assert _variants(read_sheet(text)) == [("34B", "Black", Decimal("650"), 5)]


def test_header_names_are_forgiving() -> None:
    header = "\ufeffName ,Category,Sizes,Color,Price,Old price,STOCK"
    sheet = _read("Soft Bra,Padded Bra,34B,Black,650,800,5", header=header)

    assert sheet.errors == ()
    assert sheet.products[0].variants[0].old_price == Decimal("800")


def test_empty_rows_are_skipped_and_row_numbers_match_the_spreadsheet() -> None:
    sheet = _read(",,,,,", "", "Soft Bra,Padded Bra,34B,Black,,5", "  , ,,,,")

    assert _problems(sheet) == [(4, "Write the price.")]


@pytest.mark.parametrize(("typed", "price"), [
    ("650", "650"), ("650.50", "650.50"), ("৳1,250", "1250"), ("Tk 650", "650"), ("650/-", "650"),
    ("৬৫০", "650"), ("1,25,000", "125000"),
])
def test_prices_can_be_typed_the_usual_ways(typed: str, price: str) -> None:
    sheet = _read(f'Soft Bra,Padded Bra,34B,Black,"{typed}",5')

    assert _variants(sheet) == [("34B", "Black", Decimal(price), 5)]


@pytest.mark.parametrize(("typed", "stock"), [("5", 5), ("5.0", 5), ("1,200", 1200), ("৫", 5)])
def test_stock_can_be_typed_the_usual_ways(typed: str, stock: int) -> None:
    assert _variants(_read(f'Soft Bra,Padded Bra,34B,Black,650,"{typed}"'))[0][3] == stock


# --- Mistakes ---
NO_STOCK = "Write the stock: how many pieces you have. Write 0 if there are none."
NOT_HIGHER = "The old price must be higher than the price. Leave it empty if there is none."


@pytest.mark.parametrize(("row", "message"), [
    (",Padded Bra,34B,Black,650,5", "Write the product's name."),
    ("X,Padded Bra,34B,Black,650,5", "The name is too short."),
    ("Soft Bra,,34B,Black,650,5", "Write the category."),
    ("Soft Bra,Padded Bra,34B,Black,cheap,5", 'The price "cheap" is not a number.'),
    ("Soft Bra,Padded Bra,34B,Black,0,5", "The price must be more than 0."),
    ("Soft Bra,Padded Bra,34B,Black,-5,5", "The price must be more than 0."),
    ("Soft Bra,Padded Bra,34B,Black,650.555,5", "The price can have at most 2 decimals."),
    ("Soft Bra,Padded Bra,34B,Black,99999999999,5", "The price is too high."),
    ("Soft Bra,Padded Bra,34B,Black,NaN,5", 'The price "NaN" is not a number.'),
    ('Soft Bra,Padded Bra,34B,Black,"650,50",5', 'The price "650,50" is not a number.'),
    ("Soft Bra,Padded Bra,34B,Black,650,", NO_STOCK),
    ("Soft Bra,Padded Bra,34B,Black,650,-1", "The stock must be a whole number, 0 or more."),
    ("Soft Bra,Padded Bra,34B,Black,650,2.5", "The stock must be a whole number, 0 or more."),
    ("Soft Bra,Padded Bra,34B,Black,650,many", "The stock must be a whole number, 0 or more."),
    ("Soft Bra,Padded Bra,34B,Black,650,100001", "The stock can be at most 100000."),
    (f"Soft Bra,Padded Bra,{'3' * 61},Black,650,5", "A size can have at most 60 characters."),
])
def test_says_what_is_wrong_in_a_row(row: str, message: str) -> None:
    assert _problems(_read(row)) == [(2, message)]


@pytest.mark.parametrize("old_price", ["650", "600"])
def test_an_old_price_must_be_higher_than_the_price(old_price: str) -> None:
    sheet = _read(f"Soft Bra,Padded Bra,650,{old_price},5", header="name,category,price,old_price,stock")

    assert _problems(sheet) == [(2, NOT_HIGHER)]


def test_the_same_size_and_colour_cannot_be_listed_twice() -> None:
    sheet = _read("Soft Bra,Padded Bra,34B,Black,650,5", 'Soft Bra,,"34b, 36B",black,650,2')

    assert _problems(sheet) == [(3, 'Row 2 has 34B / Black already. Put its stock in one row.')]


@pytest.mark.parametrize(("row", "message"), [
    ("Soft Bra,,,Black,650,5", "Other rows of this product have a size. Write one here too."),
    ("Soft Bra,,36B,,650,5", "Other rows of this product have a colour. Write one here too."),
])
def test_sizes_and_colours_are_given_for_every_row_or_for_none(row: str, message: str) -> None:
    assert _problems(_read("Soft Bra,Padded Bra,34B,Black,650,5", row)) == [(3, message)]


def test_rows_of_one_product_cannot_disagree() -> None:
    sheet = _read("Soft Bra,Padded Bra,34B,Black,650,5", "Soft Bra,Nightwear,36B,Black,650,5")

    assert _problems(sheet) == [
        (3, 'Row 2 has the category "Padded Bra" for this product. Use the same one.'),
    ]


def test_one_sku_cannot_be_used_for_several_sizes() -> None:
    header = "name,category,size,price,stock,sku"
    sheet = _read('Soft Bra,Padded Bra,"34B, 36B",650,5,MY-1', header=header)

    assert _problems(sheet) == [(2, "One SKU cannot be used for 2 sizes or colours. Give each its own row.")]


def test_the_same_sku_cannot_be_used_twice() -> None:
    header = "name,category,size,price,stock,sku"
    sheet = _read("Soft Bra,Padded Bra,34B,650,5,MY-1", "Lace Bra,Padded Bra,34B,650,5,my-1", header=header)

    assert _problems(sheet) == [(3, 'Row 2 uses the SKU "my-1" already.')]


def test_every_mistake_is_reported_at_once() -> None:
    sheet = _read("Soft Bra,,34B,Black,,5", "Lace Bra,Padded Bra,34B,Black,650,none")

    assert [row for row, _ in _problems(sheet)] == [2, 2, 3]


# --- The file itself ---
def test_names_the_columns_that_are_missing() -> None:
    sheet = _read("Soft Bra,650", header="name,price")

    assert _problems(sheet) == [(1, "These columns are missing: category, stock. Use the template.")]
    assert sheet.products == ()


def test_a_column_may_not_be_there_twice() -> None:
    sheet = _read("Soft Bra,Padded Bra,650,5,a.jpg,b.jpg", header="name,category,price,stock,photo,photo")

    assert _problems(sheet) == [
        (1, 'The column "photos" is there twice. Use one, with commas in it if needed.'),
    ]


def test_bangla_that_excel_turned_into_question_marks_is_refused() -> None:
    sheet = _read("Soft Bra,??? ????,Padded Bra,650,5", header="name,name_bn,category,price,stock")

    [(row, message)] = _problems(sheet)
    assert row == 2 and "CSV UTF-8" in message


def test_unknown_columns_are_pointed_out_but_allowed() -> None:
    sheet = _read("Soft Bra,Padded Bra,650,5,blue shelf", header="name,category,price,stock,Where")

    assert sheet.errors == () and len(sheet.products) == 1
    assert [(n.row, n.message) for n in sheet.notices] == [(1, 'The column "Where" is not used.')]


@pytest.mark.parametrize("text", ["", "   \n", HEADER, f"{HEADER}\n,,,,,"])
def test_an_empty_list_is_an_error(text: str) -> None:
    assert _problems(read_sheet(text)) == [(1, "The list is empty.")]


def test_a_file_saved_with_lost_letters_is_refused() -> None:
    sheet = _read("Soft Bra \ufffd\ufffd,Padded Bra,34B,Black,650,5")

    [(row, message)] = _problems(sheet)
    assert row == 1 and "CSV UTF-8" in message


def test_a_spreadsheet_file_that_is_not_csv_is_refused() -> None:
    [(row, message)] = _problems(read_sheet("PK\x03\x04\x14\x00\x06\x00\ufffd!\x00"))

    assert row == 1 and "CSV UTF-8" in message


def test_very_long_lists_are_refused() -> None:
    rows = [f"Bra {n},Padded Bra,34B,Black,650,5" for n in range(MAX_ROWS + 1)]

    assert _problems(_read(*rows)) == [
        (1, f"The list has {MAX_ROWS + 1} rows. Upload at most {MAX_ROWS} at a time.")
    ]


def test_too_many_sizes_and_colours_in_one_product_are_refused() -> None:
    sizes, colors = ", ".join(map(str, range(20))), ", ".join(f"c{n}" for n in range(20))
    sheet = _read(f'Soft Bra,Padded Bra,"{sizes}","{colors}",650,5')

    assert _problems(sheet) == [(2, "This makes 400 sizes and colours. A product can have at most 200.")]


@pytest.mark.parametrize(
    ("column", "limit"),
    [("category", MAX_GROUP_NAME), ("brand", MAX_GROUP_NAME), ("description", MAX_DESCRIPTION)],
)
def test_very_long_texts_are_refused(column: str, limit: int) -> None:
    header = f"name,{'' if column == 'category' else 'category,'}price,stock,{column}"
    row = f"Soft Bra,{'' if column == 'category' else 'Padded Bra,'}650,5,"

    assert _read(row + "x" * limit, header=header).errors == ()
    assert _problems(_read(row + "x" * (limit + 1), header=header))[0] == (
        2, f"The {column} can have at most {limit} characters.",
    )
