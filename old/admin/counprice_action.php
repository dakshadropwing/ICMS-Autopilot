<?php
include('../connection.php');
if(isset($_POST['counrate_submit']))
{
   $venid=$_REQUEST['id'];
   $conid=$_REQUEST['id2'];

$addRows=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addRows;$i++)

	{

	  $incr_id="select * from t_idgen where f_name ='t_country_price'";

	  $sql_id=mysql_query($incr_id);

	  $row_id=mysql_fetch_array($sql_id);

	  $gen_id1=$row_id['f_id'];	

	 

	  $auto_id=$gen_id1+1;	

	

	  $item_sql="insert into t_country_price values('$auto_id','$conid','".$_POST['stuff_'.$i]."','".$_POST['weit_'.$i]."','".$_POST['rate_'.$i]."','Active')";

	 $item_qry=mysql_query($item_sql) or die(mysql_error());

	

		if($item_qry)

			{
				mysql_query("update t_idgen set f_id='$auto_id' where f_name ='t_country_price'");
				$r="Record Inserted Successfully...";	

			}
	}


}




?>