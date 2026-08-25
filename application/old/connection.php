<?php

	/*$con=mysql_connect("localhost","root","root");	*/ 
	
	/*$con=mysql_connect("localhost","root","");

	if(!$con) die("Failed to connect to database!");

	$status = mysql_select_db('uniex', $con);

	if(!$status) die("Failed to select database!");*/
	
	$con=mysql_connect("localhost","uniex_uniex12","usruniex123");

	if(!$con) die("Failed to connect to database!");

	$status = mysql_select_db('uniex_uniex', $con);

	if(!$status) die("Failed to select database!");
	
?>
