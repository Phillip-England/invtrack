


- web application written in Rust
- Axum framework for web server logic
- sqlite for database
- need a store table for tracking chickfila locations
- need a vendor table for adding vendors to locations
- need a invoice table for tracking invoices associated with vendors
- vendors also have a color associated with them
- the web ui allows us to create locations
- selecting a location with open up a calendar view
- we can navigate forward and backwards through months using the UI
- clicking on a day will cause us to add an invoice to that day
- the invoice data is very simple, we do not need totals or anything like that, just the date
- imagine we add an invoice for Frontier Produce on 1/1/2025 and imagine their color is blue, then we will see a blue dot on 1/1/25 in the calendar view
- the color selection allows us to pick whatever color want via a hex code maybe even have a UI interface for selecting the color small and simple
- we can export a certain month of the calendar and thatll give us a image of the calendar with all the dots and the like, that is the real purpose of the calendar. At the top of the image, the stores name will appear, and then the image will also have a key which allows us to see which colors on the calendar associate with which vendors
- should be super simple and not making use of crazy libs, just focused on the logic and use plain javascript if possible.
- should be super simple to install using 'make install'
- we should be able to have two invoices from the same vendor on the same day