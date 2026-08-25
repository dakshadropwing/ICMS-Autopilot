<?php
$dbServer='localhost';
$dbUser='demoorgi_client';
$dbPass='client@2016';
$dbName='demoorgi_client';

$connect = new mysqli($dbServer,$dbUser,$dbPass,$dbName);
	if($connect->connect_error)
		{
		die();
		}
?>