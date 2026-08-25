<?php
include('../connection.php'); 
if(isset($_POST['agree_submit']))
{
	 $cusname = $_POST['selcus'];
	 $selectcus = "select * from t_cust_agri where f_com_name!='".$cusname."'";
	$slectqry = mysql_query($selectcus);
	 $selectnum = mysql_num_rows($slectqry);
	$selocean = "select * from t_idgen where f_name ='t_cust_agri'";
	$qryocean = mysql_query($selocean);
	
	$fetocean = mysql_fetch_array($qryocean);
	
	$f_genid = $fetocean['f_id'];
	
	$id = $f_genid+1;
	
	
	 $vennam = $_POST['selven'];
	 $fuelch = $_POST['fuelsel'];
	 $dpla = $_POST['seldest'];
		
	 
		if($selectnum==0)
		{ 
			
	       		 $ins = "insert into t_cust_agri values('$id','$cusname','$vennam','$fuelch','$dpla')";
	       		$qry = mysql_query($ins);
	
			if($qry)
			  {
				mysql_query("UPDATE t_idgen SET f_id='$id' WHERE f_name='t_cust_agri'");	
			
			  }
			
	}
	
	$addRows=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addRows;$i++)

	{

	  $incr_id="select * from t_idgen where f_name ='t_cusagriweit'";

	  $sql_id=mysql_query($incr_id);

	  $row_id=mysql_fetch_array($sql_id);

	  $gen_id1=$row_id['f_id'];	

	 

	  $auto_id=$gen_id1+1;	
    
	
	

	 $item_sql="insert into t_cusagriweit values('$auto_id','$id','".$_POST['stuff_'.$i]."','".$_POST['weit_'.$i]."','".$_POST['rate_'.$i]."')";

	 $item_qry=mysql_query($item_sql) or die(mysql_error());

	

		if($item_qry)

			{
				mysql_query("update t_idgen set f_id='$auto_id' where f_name ='t_cusagriweit'");	

			}
	}


}

?>