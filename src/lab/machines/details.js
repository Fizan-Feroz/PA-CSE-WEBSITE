// The longer explanation for each part: how it works, and what to look for in the 3D model.
// The one-line `text` in models/ is what shows beside the model; this shows in the Parts box.
export const DETAILS = {
  pc: {
    psu: {
      how: 'Mains electricity is alternating and far too high for chips. The supply rectifies it, switches it on and off very fast through a small transformer, and smooths the result into steady DC. The CPU and graphics card take most of their power from the 12 V wires.',
      look: 'The mains socket and red switch at the back, and the bundles of wires leaving the front. Remove the power supply and every power cable goes with it.'
    },
    motherboard: {
      how: 'Thin copper tracks, laid in several layers, carry signals and power between the sockets. Coils and capacitors next to the CPU turn 12 V into the much lower voltage the CPU needs. The chipset links slower parts such as drives and USB ports.',
      look: 'The CPU socket, four memory slots, the long PCIe slots, the round clock battery, and the ridged heatsink over the chipset. Take out the CPU to see the contacts in its socket.'
    },
    cpu: {
      how: 'The silicon chip itself is small and sits under the metal lid. Hundreds of contacts underneath carry power, memory signals and PCIe signals. Each core has its own fetch, decode and execute hardware, so an 8-core CPU can run eight streams of instructions at the same time.',
      look: 'The gold triangle in one corner. It lines up with a mark on the socket, so the CPU can only be fitted the right way round.'
    },
    cooler: {
      how: 'Thermal paste fills the tiny gaps between the CPU lid and the metal base. Heat pipes hold a little liquid that boils at the hot end and condenses at the cool end, moving heat quickly to thin fins. The fan blows the heat off the fins.',
      look: 'The copper base, the four bent heat pipes and the stack of fins. The many thin fins give a large surface for air to touch.'
    },
    ram: {
      how: 'Each bit is a charge on a tiny capacitor. The charge leaks away, so the memory rewrites every bit many times a second. That is why it is called dynamic RAM, and why it forgets everything without power. Two matching sticks let the CPU use two channels at once.',
      look: 'The black memory chips on both faces, the gold contacts, and the notch that is off-centre so a stick cannot go in backwards.'
    },
    gpu: {
      how: 'A CPU has a few powerful cores. A graphics chip has hundreds or thousands of simple ones that do the same sum on many pixels at once. It has its own fast memory for pictures, and the same design suits machine learning.',
      look: 'Two fans, copper heat pipes along the edge, the gold strip that fits the PCIe slot, and the monitor sockets on the metal bracket. It also has its own power cable.'
    },
    ssd: {
      how: 'Flash memory traps charge in cells that keep it for years without power. A controller chip spreads the writing around, because each cell wears out after a limited number of writes. With no moving parts there is no seek time or waiting for a disk to turn.',
      look: 'Two connectors side by side at the bottom: a short one for data and a longer one for power.'
    },
    fans: {
      how: 'Moving air in one direction carries heat out of the case. Air enters at the front, passes the drives, graphics card and CPU cooler, and leaves at the back near the top, where the warm air collects.',
      look: 'The large fan at the front, the smaller one behind the CPU, and the slots in the roof. Press power to see them turn.'
    },
    monitor: {
      how: 'The graphics card sends the colour of every pixel, usually 60 times a second or more. In an LCD, a white light shines through liquid crystals that act as tiny shutters in front of red, green and blue filters.',
      look: 'The screen while the PC starts. The messages change as the firmware hands over to the operating system.'
    }
  },
  cpu: {
    pc: {
      how: 'After each fetch the PC goes up by one, so instructions run in order. A jump instruction puts a different address in it, and that is all a loop or an if statement is at this level.',
      look: 'The A × B program. When JNZ runs and the accumulator is not zero, the PC goes back to 0. The lamps show the same number in binary.'
    },
    mar: {
      how: 'Memory needs the address to stay steady while it finds the cell. The MAR holds it there. An address with more bits can reach more memory: 4 bits are enough for the 16 cells here, and 32 bits can number about 4 billion bytes.',
      look: 'In a fetch it gets the PC value. In an execute step it gets the address written in the instruction.'
    },
    mdr: {
      how: 'Memory is much slower than the CPU, so values wait in the MDR on their way in or out. Both instructions and data pass through it, because both are kept in the same memory.',
      look: 'It holds text such as "ADD 14" after a fetch, but a plain number after reading data. In a real CPU both are just bits.'
    },
    ir: {
      how: 'An instruction has two parts: the operation, such as ADD, and the operand, here an address. The IR keeps the instruction still while the control unit works on it, which frees the MDR to fetch data.',
      look: 'It changes once for each instruction, while the other registers may change several times.'
    },
    cu: {
      how: 'It decodes the operation and switches on the right control signals in the right order: which register to copy from, whether memory reads or writes, what the ALU should do. The clock sets the pace. Some control units are fixed logic, and others follow small built-in programs called microcode.',
      look: 'The red control wires leading to the parts above and below it.'
    },
    alu: {
      how: 'It is built from logic gates. A row of adders adds two binary numbers, and subtracting is done by adding the negative (two\'s complement). It also reports facts about the result, such as "it was zero", which jumps use.',
      look: 'The notched shape painted on top. That is the usual symbol for an ALU: two inputs at the wide side, one result at the narrow side.'
    },
    acc: {
      how: 'Early computers had one main register like this one, so every sum started and ended here. Modern CPUs have many general registers, which saves trips to memory.',
      look: 'Run A − B with B larger than A. The answer is negative, and the leftmost lamps light up: that is two\'s complement, shown here with 12 bits.'
    },
    abus: {
      how: 'Each wire carries one bit. The CPU puts an address on the wires, and memory uses it to select one cell. The address only ever goes from the CPU to memory in this machine.',
      look: 'Eight parallel lines, and a yellow packet that always moves to the right.'
    },
    dbus: {
      how: 'The number of wires decides how many bits move at once. A 64-bit data bus moves 8 bytes in one go. Programs and data share this one bus, so they have to take turns. This limit is called the von Neumann bottleneck.',
      look: 'The packet moves left for a read and right for a write.'
    },
    ram: {
      how: 'Any cell can be reached in about the same time, which is what "random access" means. Nothing marks a cell as an instruction or a number. It depends only on whether the PC or an instruction points at it.',
      look: 'Cells 0 onwards hold the program and cells 12 to 15 hold numbers. Watch cell 15 for the answer.'
    }
  },
  hdd: {
    platter: {
      how: 'The disk is metal or glass, polished very smooth, with a magnetic film on both sides. Data is stored in rings called tracks. All the tracks at the same distance from the centre, on every surface, form a cylinder. Outer tracks are longer, so real drives fit more sectors on them.',
      look: 'Two platters, one above the other. The thin lines mark tracks and sectors. On a real disk you cannot see them.'
    },
    spindle: {
      how: 'The motor is inside the hub and turns every platter together. A faster spin brings each sector round sooner: one turn takes 11.1 ms at 5400 RPM and 8.3 ms at 7200 RPM.',
      look: 'The ring of six screws that clamps the platters, and the yellow dot that shows the turning.'
    },
    arm: {
      how: 'All the arms are one solid piece, so every head moves together. Moving the arm is the seek, and it is often the slowest part of a read. That is why operating systems sort disk requests to keep arm movement short.',
      look: 'The arm narrows towards the head, and has a hole cut in it. Less weight means it can start and stop faster.'
    },
    head: {
      how: 'Air dragged along by the spinning platter lifts the head, which floats a few nanometres above the surface. To write, a tiny coil magnetises the film. To read, a sensor changes its electrical resistance as magnetised spots pass. A bump or a speck of dust can cause a head crash.',
      look: 'The small block at the tip, held by a thin spring. It lights up while it reads. Fine copper wires run back along the arm.'
    },
    coil: {
      how: 'Current in the coil makes a magnetic field that pushes against the magnets, as in a loudspeaker. More current pushes harder, and reversing it swings the arm the other way. The drive reads position marks on the platter to correct its aim.',
      look: 'The copper winding on the opposite side of the pivot from the head. When the head goes in, the coil goes the other way.'
    },
    magnet: {
      how: 'These are very strong neodymium magnets. Two halves with opposite poles face the coil, so the two sides of the coil are pushed in the same direction and the arm swings.',
      look: 'The red and blue halves under the coil, coloured here to show the two poles.'
    },
    ramp: {
      how: 'When power goes off, the arm slides up this ramp so the head never lands on the platter. Laptop drives also do this when they sense a fall. Some older drives parked the heads on a rough strip near the centre instead.',
      look: 'The small white block at the edge of the platter, next to the outermost track.'
    },
    sector: {
      how: 'Along with your data, a sector stores a marker so the drive can find it and extra bits for correcting errors. Sectors were 512 bytes for many years. Most new drives use 4096 bytes.',
      look: 'The yellow patch. Read it, then press Next sector: there is no seek and no wait, which is why reading a file in order is much faster than jumping around.'
    },
    board: {
      how: 'It turns a block number from the computer into a real track, surface and sector. It also runs the motor, corrects errors, and keeps recent data in its own cache memory. On a real drive this board is underneath.',
      look: 'The main chip, the smaller cache chip, and the flat orange cable to the arm. The gold contacts at the end are the data and power connector.'
    }
  },
  keyboard: {
    keys: {
      how: 'Sixteen keys would need sixteen wires if each had its own. In a 4 by 4 grid they need only eight. The saving grows: 104 keys fit in a grid with far fewer wires than keys.',
      look: 'The small orange diode next to each switch. It lets current through one way only, so pressing several keys does not make a false "ghost" key appear.'
    },
    switch: {
      how: 'A spring holds the key up, and the yellow stem holds the two contacts apart. Pressing the key moves the stem out of the way, the contacts touch, and current can flow. Many cheaper keyboards use a rubber dome and printed plastic sheets instead.',
      look: 'Choose this part, then press any key. The spring squeezes, the copper contacts meet and the lamp turns on.'
    },
    columns: {
      how: 'Only one column has the signal at any moment. If a row then shows the signal, the controller knows the key: it is where that column and that row cross.',
      look: 'The columns light one after another during a scan. A real keyboard does this too fast to see.'
    },
    rows: {
      how: 'Each row wire is an input to the controller. A small resistor holds it at a known level when no key is pressed, so it never picks up a random value.',
      look: 'A row lights only when the scanned column has a pressed key. Hold Shift and press another key to see two hits.'
    },
    controller: {
      how: 'It is a complete small computer, with a processor, memory and its own program (firmware). It scans the grid, waits for contacts to stop bouncing, which usually takes under 5 ms, and builds the report for USB.',
      look: 'Legs on all four sides, and the silver crystal nearby that keeps its timing steady.'
    },
    cable: {
      how: 'USB has two data wires and two power wires. The computer asks the keyboard for news at regular intervals. The keyboard never starts the conversation. The basic report is eight bytes and can hold up to six ordinary keys at once.',
      look: 'The yellow pulse travelling from the controller to the plug.'
    },
    screen: {
      how: 'The USB driver receives the report, and the operating system uses the chosen layout to turn the code into a character. The same key can give a different letter with a Kannada or French layout. The character then goes to the program you are using.',
      look: 'Letters appear only at the last step. The keyboard itself never knows which letter is shown.'
    }
  },
  printer: {
    drum: {
      how: 'The coating is a photoconductor. In the dark it holds charge like an insulator. Where light falls it conducts, and the charge drains away to the metal core. The drum is smaller around than a page is long, so it turns several times for one sheet.',
      look: 'The picture on the drum is mirrored. It comes out the right way round once it is pressed onto paper.'
    },
    charge: {
      how: 'A high voltage on this soft roller puts an even charge on the drum as they turn together. Older printers used a thin high-voltage wire instead, which made more ozone.',
      look: 'The drum turns blue with small minus signs once it is charged. Break this roller and the page comes out solid black.'
    },
    laser: {
      how: 'The laser never moves. It switches on and off millions of times a second while a spinning mirror sweeps the light sideways. A long lens keeps the dot sharp and evenly spaced across the page, and a folding mirror sends it down to the drum.',
      look: 'The brass laser, the pale blue lens and the tilted mirror. Follow the red light through them during the Expose step.'
    },
    mirror: {
      how: 'As a face turns, the reflected light swings across the drum and draws one row of dots. Then the next face begins the next row. The drum turns slightly in between, so the rows stack up into a page.',
      look: 'Six faces, so one turn of the mirror draws six rows. It is slowed down here. Real ones turn many thousands of times a minute.'
    },
    toner: {
      how: 'Toner is mostly plastic, ground to a fine powder with colour added. A stirrer stops it clumping, and a blade leaves a thin, even, charged layer on the developer roller. That layer jumps to the drum wherever the laser has been.',
      look: 'The open end shows the black powder, the white stirrer and the steel blade over the roller. Choose "Toner is empty", press Print, and the powder is gone.'
    },
    transfer: {
      how: 'Opposite charges attract. The roller charges the back of the paper positive, which pulls the negative toner off the drum. Damp paper leaks charge, so it often prints faintly.',
      look: 'It sits directly below the drum, with the paper squeezed between them.'
    },
    tray: {
      how: 'The roller must move one sheet and leave the rest. A separation pad or a second roller holds the lower sheets back by friction. A worn, shiny roller slips, which is a common cause of paper jams.',
      look: 'The stack of paper, the rubber pick-up roller, and the next pair of rollers that take the sheet to the drum.'
    },
    paper: {
      how: 'Sensors along the path check that the sheet arrives on time. If one is late the printer stops and reports a jam. A laser printer has to print a whole page without pausing, so it stores the page in memory first.',
      look: 'After Transfer the text is grey, because it is still loose powder. After Fuse it is black and fixed.'
    },
    fuser: {
      how: 'Heat softens the plastic in the toner and pressure pushes it into the paper fibres. Heating up is the main reason the first page takes longer. A sensor controls the temperature and a separate cut-out stops it overheating.',
      look: 'The glowing lamp inside the hollow top roller, and the soft orange roller pressing up from below. Never touch the fuser in a printer that has just been used.'
    },
    cleaner: {
      how: 'Not all the toner moves to the paper. A flexible blade wipes the rest into a waste bin, and the remaining charge is cleared, so the drum is ready to be charged again.',
      look: 'The orange blade touching the drum, and the bin of waste powder behind it.'
    }
  }
};
